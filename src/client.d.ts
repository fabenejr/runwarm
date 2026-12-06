export interface HookContext {
  workerId: string
}

export interface CaseContext extends HookContext {
  caseName: string
}

export interface InstanceContext extends CaseContext {
  /** Unique within the run. Use it to name per-case resources such as a database schema. */
  instanceId: string
}

/** One application per worker, shared by its cases one at a time and reset between them. */
export interface AppProfile<App extends { url: string }> {
  start(context: HookContext): App | Promise<App>
  prepare?(app: App, context: CaseContext): unknown
  reset(app: App, context: CaseContext): unknown
  stop(app: App): unknown
}

/**
 * Shared state booted once per worker, and an application instance of its own for
 * each case. Cases run concurrently in the worker (see app-instances), so everything
 * a case can change must live in its instance, never in `Shared` or in globals.
 */
export interface IsolatedAppProfile<Shared, Instance extends { url: string }> {
  boot?(context: HookContext): Shared | Promise<Shared>
  instance(shared: Shared, context: InstanceContext): Instance | Promise<Instance>
  dispose(shared: Shared, instance: Instance, context: InstanceContext): unknown
  shutdown?(shared: Shared): unknown
}

export declare function defineAppProfile<Shared, Instance extends { url: string }>(
  profile: IsolatedAppProfile<Shared, Instance>,
): IsolatedAppProfile<Shared, Instance>
export declare function defineAppProfile<App extends { url: string }>(profile: AppProfile<App>): AppProfile<App>

export declare function withApp<T>(
  caseName: string,
  run: (app: { url: string; workerId: string }) => T | Promise<T>,
): Promise<T>
