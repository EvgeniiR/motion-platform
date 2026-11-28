export interface MotionQueryable {
  query<Row extends object = Record<string, unknown>>(
    sql: string,
    parameters?: readonly unknown[],
  ): Promise<{ readonly rows: Row[]; readonly rowCount: number }>
  exec(sql: string): Promise<void>
}

/** Structural subset of the shared host database. */
export interface MotionDatabase extends MotionQueryable {
  transaction<T>(run: (connection: MotionQueryable) => Promise<T>): Promise<T>
}
