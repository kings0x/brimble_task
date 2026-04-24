import { Hono } from 'hono'

export function createLogsRouter(): Hono {
  return new Hono()
}
