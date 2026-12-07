import { NextResponse } from "next/server";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

function resolveEngineBinary(): string {
  const candidates = [
    process.env.SCALELAB_ENGINE_BIN,
    path.resolve(process.cwd(), "..", "engine", "build", "scalelab_cli"),
    path.resolve(process.cwd(), "engine", "build", "scalelab_cli"),
  ].filter(Boolean) as string[];

  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  throw new Error(
    "Compiled C++20 engine binary (scalelab_cli) not found. Build it via: cmake -S engine -B engine/build && cmake --build engine/build"
  );
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const binary = resolveEngineBinary();
    const payload = JSON.stringify(body);
    if (payload.length > 250_000) {
      return NextResponse.json({ valid: false, validation_errors: ["Simulation payload too large."] }, { status: 400 });
    }

    const started = performance.now();
    const output = await new Promise<string>((resolve, reject) => {
      const child = spawn(binary, [], { stdio: ["pipe", "pipe", "pipe"] });
      let stdout = "";
      let stderr = "";
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        reject(new Error("C++ simulation engine timed out (10s limit)."));
      }, 10_000);

      child.stdout.on("data", (chunk: Buffer) => {
        stdout += chunk.toString("utf-8");
      });
      child.stderr.on("data", (chunk: Buffer) => {
        stderr += chunk.toString("utf-8");
      });
      child.on("error", (err) => {
        clearTimeout(timer);
        reject(err);
      });
      child.on("close", (code) => {
        clearTimeout(timer);
        if (code !== 0) {
          reject(new Error(stderr || `scalelab_cli exited with status ${code}`));
        } else {
          resolve(stdout);
        }
      });
      child.stdin.write(payload);
      child.stdin.end();
    });

    const elapsed = Math.round((performance.now() - started) * 100) / 100;
    const parsed = JSON.parse(output);
    parsed.engine_runtime_ms = elapsed;
    return NextResponse.json(parsed);
  } catch (err) {
    return NextResponse.json(
      {
        valid: false,
        validation_errors: [err instanceof Error ? err.message : "Simulation execution failed."],
      },
      { status: 500 }
    );
  }
}
