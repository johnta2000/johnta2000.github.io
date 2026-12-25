import { cronJobs, makeFunctionReference } from "convex/server";

const crons = cronJobs();
crons.interval("Check deal email activation", { minutes: 15 },
  makeFunctionReference("notifications:checkWorkflow"));
crons.hourly("Pacific reminders and Sunday roundup", { minuteUTC: 0 },
  makeFunctionReference("notifications:schedule"));
crons.interval("Recover interrupted notification deliveries", { minutes: 5 },
  makeFunctionReference("notifications:recover"));
export default crons;
