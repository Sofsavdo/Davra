import { Inject, Injectable } from '@nestjs/common';
import { type Queue } from 'bullmq';
import { BROADCAST, MAINTENANCE, NOTIFICATIONS } from '../queues/queues.module';

const BUCKETS = [0.025, 0.05, 0.1, 0.2, 0.3, 0.5, 1, 2.5, 5];

/**
 * Prometheus text exposition written by hand (no library, TZ 7.6): request counts and latency,
 * queue depth (a growing `failed` count is the dead-letter signal) and process health.
 * Labels stay low-cardinality: method and status class only, never a URL.
 */
@Injectable()
export class MetricsService {
  private readonly requests = new Map<string, number>();
  private readonly buckets = new Array<number>(BUCKETS.length + 1).fill(0);
  private durationSum = 0;
  private durationCount = 0;

  constructor(
    @Inject(NOTIFICATIONS) private readonly notifications: Queue,
    @Inject(MAINTENANCE) private readonly maintenance: Queue,
    @Inject(BROADCAST) private readonly broadcast: Queue,
  ) {}

  observe(method: string, status: number, seconds: number): void {
    const key = `${method}|${Math.floor(status / 100)}xx`;
    this.requests.set(key, (this.requests.get(key) ?? 0) + 1);
    const i = BUCKETS.findIndex((b) => seconds <= b);
    this.buckets[i === -1 ? BUCKETS.length : i]! += 1;
    this.durationSum += seconds;
    this.durationCount += 1;
  }

  async render(): Promise<string> {
    const out: string[] = [];
    out.push('# TYPE davra_http_requests_total counter');
    for (const [key, n] of [...this.requests].sort()) {
      const [method, klass] = key.split('|');
      out.push(`davra_http_requests_total{method="${method}",status="${klass}"} ${n}`);
    }
    out.push('# TYPE davra_http_request_duration_seconds histogram');
    let cumulative = 0;
    BUCKETS.forEach((b, i) => {
      cumulative += this.buckets[i]!;
      out.push(`davra_http_request_duration_seconds_bucket{le="${b}"} ${cumulative}`);
    });
    out.push(`davra_http_request_duration_seconds_bucket{le="+Inf"} ${this.durationCount}`);
    out.push(`davra_http_request_duration_seconds_sum ${this.durationSum.toFixed(6)}`);
    out.push(`davra_http_request_duration_seconds_count ${this.durationCount}`);

    out.push('# TYPE davra_queue_jobs gauge');
    const queues: [string, Queue][] = [
      ['notifications', this.notifications],
      ['maintenance', this.maintenance],
      ['broadcast', this.broadcast],
    ];
    for (const [name, queue] of queues) {
      const counts = await queue.getJobCounts('waiting', 'active', 'delayed', 'failed');
      for (const [state, n] of Object.entries(counts)) {
        out.push(`davra_queue_jobs{queue="${name}",state="${state}"} ${n}`);
      }
    }

    const mem = process.memoryUsage();
    out.push('# TYPE davra_process_resident_memory_bytes gauge');
    out.push(`davra_process_resident_memory_bytes ${mem.rss}`);
    out.push('# TYPE davra_process_heap_used_bytes gauge');
    out.push(`davra_process_heap_used_bytes ${mem.heapUsed}`);
    out.push('# TYPE davra_process_uptime_seconds gauge');
    out.push(`davra_process_uptime_seconds ${Math.round(process.uptime())}`);
    return `${out.join('\n')}\n`;
  }
}
