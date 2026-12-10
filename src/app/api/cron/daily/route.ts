import { cronAllowed } from "@/lib/jobs/cron-auth";
import { runDailyJob } from "@/lib/jobs/daily";

// 07:00 Lagos every day (vercel.json): tasks due tomorrow, tasks newly overdue, invoices to chase.
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!cronAllowed(request)) return new Response("Not allowed.", { status: 401 });
  const report = await runDailyJob();
  console.info("[cron:daily]", JSON.stringify(report));
  return Response.json(report);
}
