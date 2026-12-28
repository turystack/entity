import { describe, expect, it } from 'vitest'

import { verdicts } from '@/verdicts/verdicts.js'

/**
 * The shape `createExceptions` of `@turystack/exceptions` builds: an `Error`
 * with a catalogue `code` and the category's `statusCode`. Restated here so
 * the test, like the package, depends on no exception library.
 */
class CatalogueError extends Error {
	constructor(
		readonly code: string,
		readonly statusCode: number,
	) {
		super(code)
	}
}

class Order {
	constructor(
		readonly status: 'paid' | 'placed' | 'shipped',
		readonly open_invoices: number,
	) {}

	checkIfCanCancel(): void {
		if (this.status === 'shipped') {
			throw new CatalogueError('order.already_shipped', 409)
		}
	}

	checkIfCanDelete(context: { has_payments: boolean }): void {
		if (context.has_payments) {
			throw new CatalogueError('order.has_payments', 409)
		}
	}

	get can() {
		return verdicts({
			cancel: () => this.checkIfCanCancel(),
		})
	}
}

describe('verdicts', () => {
	it('should answer allowed when the guard returns', () => {
		expect(new Order('paid', 0).can).toEqual({
			cancel: {
				allowed: true,
				reason: null,
			},
		})
	})

	it('should answer the code the write would throw when the guard refuses', () => {
		const order = new Order('shipped', 0)

		expect(order.can.cancel).toEqual({
			allowed: false,
			reason: 'order.already_shipped',
		})
		expect(() => order.checkIfCanCancel()).toThrow(
			expect.objectContaining({
				code: order.can.cancel.reason,
			}),
		)
	})

	it('should run a guard that takes a context the use-case loaded', () => {
		const order = new Order('placed', 0)

		expect(
			verdicts({
				cancel: () => order.checkIfCanCancel(),
				delete: () =>
					order.checkIfCanDelete({
						has_payments: true,
					}),
			}),
		).toEqual({
			cancel: {
				allowed: true,
				reason: null,
			},
			delete: {
				allowed: false,
				reason: 'order.has_payments',
			},
		})
	})

	it('should rethrow what is not a domain refusal', () => {
		for (const thrown of [
			new TypeError('this.status is undefined'),
			new CatalogueError('CONFLICT', 409),
			new CatalogueError('order.lookup_failed', 500),
			Object.assign(new Error('x'), {
				code: 'order.already_shipped',
			}),
			{
				code: 'order.already_shipped',
				statusCode: 409,
			},
		]) {
			expect(() =>
				verdicts({
					cancel: () => {
						throw thrown
					},
				}),
			).toThrow()
		}
	})

	it('should rethrow a permission or a rate refusal: not a business verdict', () => {
		for (const statusCode of [
			401,
			403,
			405,
			407,
			429,
		]) {
			expect(() =>
				verdicts({
					cancel: () => {
						throw new CatalogueError('order.not_owner', statusCode)
					},
				}),
			).toThrow('order.not_owner')
		}
	})

	it('should answer every other catalogue 4xx as a verdict', () => {
		for (const statusCode of [
			400,
			404,
			409,
			410,
			422,
		]) {
			expect(
				verdicts({
					cancel: () => {
						throw new CatalogueError('order.already_shipped', statusCode)
					},
				}).cancel,
			).toEqual({
				allowed: false,
				reason: 'order.already_shipped',
			})
		}
	})

	it('should refuse a guard that returns a value, false included', () => {
		for (const returned of [
			false,
			true,
			null,
			0,
			'no',
		]) {
			expect(() =>
				verdicts({
					cancel: (() => returned) as () => void,
				}),
			).toThrow("the guard of 'cancel' returned")
		}
	})

	it('should refuse a guard that returns a promise', () => {
		expect(() =>
			verdicts({
				cancel: (async () => {}) as () => void,
			}),
		).toThrow("the guard of 'cancel' returned a promise")
	})

	it('should leave no unhandled rejection behind an async guard', async () => {
		// The package has no Node types; the runner is Node.
		const { process, setTimeout } = globalThis as unknown as {
			process: {
				off(event: string, listener: (reason: unknown) => void): void
				on(event: string, listener: (reason: unknown) => void): void
			}
			setTimeout(callback: (value: unknown) => void, ms: number): void
		}
		const unhandled: unknown[] = []
		const listen = (reason: unknown) => unhandled.push(reason)

		process.on('unhandledRejection', listen)

		try {
			expect(() =>
				verdicts({
					cancel: (async () => {
						throw new CatalogueError('order.already_shipped', 409)
					}) as () => void,
				}),
			).toThrow("the guard of 'cancel' returned a promise")

			await new Promise((resolve) => setTimeout(resolve, 20))
		} finally {
			process.off('unhandledRejection', listen)
		}

		expect(unhandled).toEqual([])
	})

	it('should answer nothing for no guards', () => {
		expect(verdicts({})).toEqual({})
	})
})
