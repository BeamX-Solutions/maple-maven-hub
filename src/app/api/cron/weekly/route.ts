import { cronAllowed } from "@/lib/jobs/cron-auth";
import { runWeeklySummary } from "@/lib/jobs/weekly";

// 07:00 Lagos on Mondays (vercel.json): the weekly summary for directors and PMs.
export const maxDuration = 300;

export async function GET(request: Request) {
  if (!cronAllowed(request)) return new Response("Not allowed.", { status: 401 });
  const report = await runWeeklySummary();
  console.info("[cron:weekly]", JSON.stringify(report));
  return Response.json(report);
}
