import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, type PaymentMethod } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { STARS_PER_PAID_MESSAGE } from '../broadcast/broadcast-engine.service';

const INVOICEABLE = ['approved', 'active', 'paused', 'finished'];
export const DEFAULT_DUE_DAYS = 7;

export interface InvoiceRow {
  id: string;
  number: string;
  sponsorId: string;
  sponsorName: string;
  campaignId: string;
  campaignName: string;
  amountUzs: number;
  paidUzs: number;
  balanceUzs: number;
  status: string;
  overdue: boolean;
  issuedAt: Date;
  dueAt: Date;
  paidAt: Date | null;
}

/**
 * Invoices and manual payments (TZ 5.3 step 6, 8.2.10). Money is only ever added to the append-only
 * `payments` journal; an invoice balance is its amount minus the journal's sum.
 */
@Injectable()
export class FinanceService {
  constructor(private readonly prisma: PrismaService) {}

  async issue(campaignId: string, actorId: string | null, dueAt?: Date) {
    const campaign = await this.prisma.campaign.findUnique({ where: { id: campaignId } });
    if (!campaign)
      throw new NotFoundException({ code: 'CAMPAIGN_NOT_FOUND', message: 'Not found' });
    if (!INVOICEABLE.includes(campaign.status) || campaign.priceUzs <= 0) {
      throw new ConflictException({
        code: 'CAMPAIGN_STATE',
        message: 'Only an approved campaign with a price can be invoiced',
      });
    }
    const due = dueAt ?? new Date(Date.now() + DEFAULT_DUE_DAYS * 86_400_000);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const seq = await tx.$queryRaw<{ n: bigint }[]>`SELECT nextval('invoice_number_seq') AS n`;
        const n = seq[0]!.n;
        const number = `INV-${new Date().getUTCFullYear()}-${String(n).padStart(6, '0')}`;
        return tx.invoice.create({
          data: {
            number,
            sponsorId: campaign.sponsorId,
            campaignId,
            amountUzs: campaign.priceUzs,
            dueAt: due,
            createdBy: actorId,
          },
        });
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException({
          code: 'INVOICE_EXISTS',
          message: 'This campaign already has a live invoice',
        });
      }
      throw error;
    }
  }

  async cancel(invoiceId: string) {
    const invoice = await this.require(invoiceId);
    const payments = await this.prisma.payment.count({ where: { invoiceId } });
    if (invoice.status !== 'issued' || payments > 0) {
      throw new ConflictException({
        code: 'INVOICE_LOCKED',
        message: 'Only an unpaid issued invoice can be cancelled',
      });
    }
    await this.prisma.invoice.update({ where: { id: invoiceId }, data: { status: 'cancelled' } });
  }

  /**
   * Records money received. The invoice row is locked, so two payments at once cannot overpay it;
   * the last payment marks the invoice paid and lets the campaign start (TZ 5.3 step 6).
   */
  async recordPayment(
    invoiceId: string,
    input: {
      amountUzs: number;
      method: PaymentMethod;
      reference?: string;
      receivedAt?: Date;
      idempotencyKey?: string;
    },
    actorId: string | null,
  ) {
    if (input.idempotencyKey) {
      const same = await this.prisma.payment.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
      });
      if (same)
        return { paymentId: same.id, invoiceStatus: (await this.require(invoiceId)).status };
    }
    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM invoices WHERE id = ${invoiceId}::uuid FOR UPDATE`;
      if (locked.length === 0) {
        throw new NotFoundException({ code: 'INVOICE_NOT_FOUND', message: 'Not found' });
      }
      const invoice = await tx.invoice.findUniqueOrThrow({ where: { id: invoiceId } });
      if (invoice.status !== 'issued') {
        throw new ConflictException({ code: 'INVOICE_LOCKED', message: 'Invoice is not open' });
      }
      const paid = await tx.payment.aggregate({
        where: { invoiceId },
        _sum: { amountUzs: true },
      });
      const balance = invoice.amountUzs - (paid._sum.amountUzs ?? 0);
      if (input.amountUzs > balance) {
        throw new BadRequestException({
          code: 'OVERPAYMENT',
          message: 'Payment is larger than the balance',
          details: { balanceUzs: balance },
        });
      }
      const payment = await tx.payment.create({
        data: {
          invoiceId,
          amountUzs: input.amountUzs,
          method: input.method,
          reference: input.reference ?? null,
          receivedAt: input.receivedAt ?? new Date(),
          idempotencyKey: input.idempotencyKey ?? null,
          recordedBy: actorId,
        },
      });
      let status: 'issued' | 'paid' = 'issued';
      if (input.amountUzs === balance) {
        status = 'paid';
        const now = new Date();
        await tx.invoice.update({
          where: { id: invoiceId },
          data: { status: 'paid', paidAt: now },
        });
        const campaign = await tx.campaign.findUniqueOrThrow({ where: { id: invoice.campaignId } });
        if (!campaign.paidAt) {
          await tx.campaign.update({ where: { id: campaign.id }, data: { paidAt: now } });
          await tx.campaignEvent.create({
            data: { campaignId: campaign.id, actorType: 'admin', actorId, action: 'paid' },
          });
        }
      }
      return { paymentId: payment.id, invoiceStatus: status };
    });
  }

  async list(filter: { sponsorId?: string; status?: string } = {}): Promise<InvoiceRow[]> {
    const rows = await this.prisma.invoice.findMany({
      where: {
        sponsorId: filter.sponsorId,
        status: filter.status as 'issued' | 'paid' | 'cancelled' | undefined,
      },
      include: {
        sponsor: { select: { name: true } },
        campaign: { select: { name: true } },
        payments: { select: { amountUzs: true } },
      },
      orderBy: { issuedAt: 'desc' },
      take: 500,
    });
    const now = Date.now();
    return rows.map((r) => {
      const paidUzs = r.payments.reduce((n, p) => n + p.amountUzs, 0);
      const open = r.status === 'issued';
      return {
        id: r.id,
        number: r.number,
        sponsorId: r.sponsorId,
        sponsorName: r.sponsor.name,
        campaignId: r.campaignId,
        campaignName: r.campaign.name,
        amountUzs: r.amountUzs,
        paidUzs,
        balanceUzs: open ? r.amountUzs - paidUzs : 0,
        status: r.status,
        overdue: open && r.dueAt.getTime() < now,
        issuedAt: r.issuedAt,
        dueAt: r.dueAt,
        paidAt: r.paidAt,
      };
    });
  }

  /** Debt and revenue per sponsor (TZ 8.2.10): invoiced, received, still owed, overdue. */
  async summary() {
    const invoices = await this.list();
    const bySponsor = new Map<
      string,
      {
        sponsorId: string;
        sponsorName: string;
        invoicedUzs: number;
        paidUzs: number;
        debtUzs: number;
        overdueUzs: number;
      }
    >();
    for (const inv of invoices) {
      if (inv.status === 'cancelled') continue;
      const row = bySponsor.get(inv.sponsorId) ?? {
        sponsorId: inv.sponsorId,
        sponsorName: inv.sponsorName,
        invoicedUzs: 0,
        paidUzs: 0,
        debtUzs: 0,
        overdueUzs: 0,
      };
      row.invoicedUzs += inv.amountUzs;
      row.paidUzs += inv.paidUzs;
      row.debtUzs += inv.balanceUzs;
      if (inv.overdue) row.overdueUzs += inv.balanceUzs;
      bySponsor.set(inv.sponsorId, row);
    }
    const sponsors = [...bySponsor.values()].sort((a, b) => b.debtUzs - a.debtUzs);
    return {
      sponsors,
      totals: sponsors.reduce(
        (t, s) => ({
          invoicedUzs: t.invoicedUzs + s.invoicedUzs,
          paidUzs: t.paidUzs + s.paidUzs,
          debtUzs: t.debtUzs + s.debtUzs,
          overdueUzs: t.overdueUzs + s.overdueUzs,
        }),
        { invoicedUzs: 0, paidUzs: 0, debtUzs: 0, overdueUzs: 0 },
      ),
    };
  }

  /** Income per campaign with the paid-broadcast Star cost (TZ 9.7 "net contribution"). */
  async revenueByCampaign() {
    const invoices = (await this.list()).filter((i) => i.status !== 'cancelled');
    const stars = await this.prisma.broadcast.groupBy({
      by: ['campaignId'],
      where: { campaignId: { not: null } },
      _sum: { paidOverflow: true },
    });
    const starsBy = new Map(
      stars.map((s) => [s.campaignId, (s._sum.paidOverflow ?? 0) * STARS_PER_PAID_MESSAGE]),
    );
    return invoices.map((i) => ({
      campaignId: i.campaignId,
      campaignName: i.campaignName,
      sponsorName: i.sponsorName,
      invoicedUzs: i.amountUzs,
      paidUzs: i.paidUzs,
      broadcastStarsCost: Math.round((starsBy.get(i.campaignId) ?? 0) * 10) / 10,
    }));
  }

  async payments() {
    return this.prisma.payment.findMany({
      include: { invoice: { select: { number: true, sponsor: { select: { name: true } } } } },
      orderBy: { receivedAt: 'desc' },
      take: 5000,
    });
  }

  private async require(id: string) {
    const invoice = await this.prisma.invoice.findUnique({ where: { id } });
    if (!invoice) throw new NotFoundException({ code: 'INVOICE_NOT_FOUND', message: 'Not found' });
    return invoice;
  }
}
