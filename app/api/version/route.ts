import { connection } from "next/server";

export async function GET() {
  await connection();
  const env = process.env;
  return Response.json({
    // GIT_SHA is set by the Docker build, VERCEL_GIT_COMMIT_SHA by Vercel.
    sha: env["GIT_SHA"] || env["VERCEL_GIT_COMMIT_SHA"] || "dev",
    builtAt: process.env.BUILT_AT ?? null,
  });
}
