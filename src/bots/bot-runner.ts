import type { BotReply, BotRequest, BotRun } from "@/bots/messages";

const SILENCE_MILLIS = 10_000;

export type BotOutcome =
  | { readonly kind: "finished"; readonly runs: readonly BotRun[] }
  | { readonly kind: "failed"; readonly reason: string; readonly output: readonly string[] };

/** Runs bots in a separate thread and ends that thread if a bot gets stuck. */
export class BotRunner {
  private worker: Worker | null = null;
  private isReady = false;
  private finish: ((outcome: BotOutcome) => void) | null = null;
  private onProgress: (done: number) => void = () => {};
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly onReady: (isReady: boolean) => void) {}

  /** Starts downloading Python before it is needed. */
  prepare(): void {
    if (this.worker) return;
    this.worker = new Worker(new URL("./bot-worker.ts", import.meta.url), { type: "module" });
    this.worker.addEventListener("message", ({ data }: MessageEvent<BotReply>) => this.read(data));
    this.worker.addEventListener("error", () => this.fail("The bot runner could not start."));
  }

  /**
   * Plays a bot on one or more markets.
   *
   * @param request the level, the code and the seeds of the markets
   * @param onProgress receives how much is done, from 0 to 1
   * @return the finished runs, or the reason why the bot failed
   */
  run(request: BotRequest, onProgress: (done: number) => void): Promise<BotOutcome> {
    this.finish?.({ kind: "failed", reason: "Stopped.", output: [] });
    this.prepare();
    this.onProgress = onProgress;
    return new Promise((resolve) => {
      this.finish = resolve;
      this.worker?.postMessage(request);
      if (this.isReady) this.watch();
    });
  }

  stop(): void {
    this.fail("Stopped.");
  }

  dispose(): void {
    this.finish = null;
    this.end();
  }

  private read(message: BotReply): void {
    if (message.kind === "ready") {
      this.isReady = true;
      this.onReady(true);
      if (this.finish) this.watch();
    } else if (message.kind === "progress") {
      this.onProgress(message.done);
      this.watch();
    } else {
      this.settle(message);
      if (!this.isReady) this.end();
    }
  }

  private watch(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(
      () => this.fail("The bot took too long. Look for a loop that never ends."),
      SILENCE_MILLIS,
    );
  }

  private fail(reason: string): void {
    this.end();
    this.settle({ kind: "failed", reason, output: [] });
  }

  private settle(outcome: BotOutcome): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const finish = this.finish;
    this.finish = null;
    finish?.(outcome);
  }

  private end(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.worker?.terminate();
    this.worker = null;
    this.isReady = false;
    this.onReady(false);
  }
}
