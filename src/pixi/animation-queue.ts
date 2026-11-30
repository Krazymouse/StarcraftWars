export class AnimationQueue {
  private jobs: ((signal: AbortSignal) => Promise<void>)[] = [];
  private active: AbortController | null = null;

  constructor(
    private readonly onBusy: (busy: boolean) => void,
    private readonly onError: () => void,
  ) {}

  get busy() {
    return this.active !== null;
  }

  add(job: (signal: AbortSignal) => Promise<void>) {
    this.jobs.push(job);

    if (this.active === null) {
      this.active = new AbortController();
      this.onBusy(true);
      void this.drain(this.active);
    }
  }

  clear() {
    this.jobs = [];
    this.active?.abort();
    this.active = null;
    this.onBusy(false);
  }

  private async drain(controller: AbortController) {
    try {
      while (!controller.signal.aborted) {
        const job = this.jobs.shift();

        if (job === undefined) {
          break;
        }

        await job(controller.signal);
      }
    } catch {
      if (!controller.signal.aborted) {
        this.jobs = [];
        this.onError();
      }
    } finally {
      if (this.active === controller) {
        this.active = null;
        this.onBusy(false);
      }
    }
  }
}
