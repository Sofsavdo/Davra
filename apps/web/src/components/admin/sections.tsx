'use client';

import { type SectionId } from '@/lib/admin';
import {
  SponsorInvoices,
  SponsorNewOrder,
  SponsorOrders,
  SponsorPrizes,
  SponsorOverview,
} from './sponsor-sections';
import { Dashboard } from './views/dashboard';
import { Analytics } from './views/analytics';
import { Users } from './views/users';
import { Moderation } from './views/moderation';
import { Content } from './views/content';
import { Settings } from './views/settings';
import { Staff } from './views/staff';
import { Audit } from './views/audit';
import { Broadcasts } from './views/broadcasts';
import { Finance } from './views/finance';
import { Prizes } from './views/prizes';
import { Recommend } from './views/recommend';
import { Health } from './views/health';
import { Alerts } from './views/alerts';
import { Reviews } from './views/reviews';
import { Sponsors } from './views/sponsors';
import { Reports } from './views/reports';
import { LiveNow } from './views/live';
import { Growth } from './views/growth';
import { Promo } from './views/promo';
import { Tasks } from './views/tasks';

export function SectionView({ section }: { section: SectionId }) {
  switch (section) {
    case 'overview':
      return <SponsorOverview />;
    case 'orders':
      return <SponsorOrders />;
    case 'newOrder':
      return <SponsorNewOrder />;
    case 'dashboard':
      return <Dashboard />;
    case 'live':
      return <LiveNow />;
    case 'growth':
      return <Growth />;
    case 'promo':
      return <Promo />;
    case 'reports':
      return <Reports />;
    case 'alerts':
      return <Alerts />;
    case 'reviews':
      return <Reviews />;
    case 'sponsors':
      return <Sponsors />;
    case 'tasks':
      return <Tasks />;
    case 'health':
      return <Health />;
    case 'analytics':
      return <Analytics />;
    case 'users':
      return <Users />;
    case 'moderation':
      return <Moderation />;
    case 'content':
      return <Content />;
    case 'prizes':
      return <Prizes />;
    case 'recommend':
      return <Recommend />;
    case 'finance':
      return <Finance />;
    case 'invoices':
      return <SponsorInvoices />;
    case 'myPrizes':
      return <SponsorPrizes />;
    case 'broadcasts':
      return <Broadcasts />;
    case 'settings':
      return <Settings />;
    case 'staff':
      return <Staff />;
    case 'audit':
      return <Audit />;
  }
}
