/**
 * Domain errors. Services throw these; route handlers map them to HTTP
 * responses of the shape `{ error: { code, message, fields?, details? } }`.
 */
export type ErrorCode =
  | 'VALIDATION'
  | 'UNAUTHENTICATED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'STORE_CLOSED'
  | 'OUT_OF_AREA'
  | 'FULFILMENT_UNAVAILABLE'
  | 'BELOW_MINIMUM'
  | 'CART_INVALID'
  | 'PAYMENT_UNAVAILABLE'
  | 'PAYMENT_FAILED'
  | 'INVALID_TRANSITION'
  | 'INTERNAL'

const STATUS: Record<ErrorCode, number> = {
  VALIDATION: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  STORE_CLOSED: 422,
  OUT_OF_AREA: 422,
  FULFILMENT_UNAVAILABLE: 422,
  BELOW_MINIMUM: 422,
  CART_INVALID: 422,
  PAYMENT_UNAVAILABLE: 503,
  PAYMENT_FAILED: 402,
  INVALID_TRANSITION: 409,
  INTERNAL: 500,
}

export class AppError extends Error {
  readonly code: ErrorCode
  readonly status: number
  readonly fields?: Record<string, string[]>
  readonly details?: unknown

  constructor(code: ErrorCode, message: string, opts: { fields?: Record<string, string[]>; details?: unknown } = {}) {
    super(message)
    this.name = 'AppError'
    this.code = code
    this.status = STATUS[code]
    this.fields = opts.fields
    this.details = opts.details
  }

  toJSON() {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.fields ? { fields: this.fields } : {}),
        ...(this.details !== undefined ? { details: this.details } : {}),
      },
    }
  }
}

export const notFound = (what = 'Resource') => new AppError('NOT_FOUND', `${what} not found`)
export const forbidden = (message = 'You do not have permission to do that') => new AppError('FORBIDDEN', message)
export const unauthenticated = () => new AppError('UNAUTHENTICATED', 'Please sign in')
export const conflict = (message: string) => new AppError('CONFLICT', message)
