/** Whether one action is open now, and the catalogue code when it is not. */
export type Verdict = {
	allowed: boolean
	reason: string | null
}

/** A catalogue code: `<module>.<name>`, snake_case — `order.already_shipped`. */
const CATALOGUE_CODE = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/

/**
 * The client errors that are not a business rule: who may act (`401`, `403`,
 * `407`), a route the request should never have reached (`405`), and how often
 * (`429`). `can` publishes what a rule of the entity decides; permission is
 * the access layer's, and a rate is the moment's — a verdict carrying either
 * would show a sentence that is not about the record.
 */
const NOT_A_BUSINESS_RULE = new Set([
	401,
	403,
	405,
	407,
	429,
])

/**
 * A refusal the domain declared: an error carrying a catalogue `code` and a
 * client-error `statusCode` that is a business refusal (`400`, `404`, `409`,
 * `410`, `422`, any other 4xx outside {@link NOT_A_BUSINESS_RULE}) — the two
 * fields every exception `createExceptions` of `@turystack/exceptions` builds
 * holds, its prefix and code snake_case. Read by shape, so the entity package
 * depends on no exception library — and a bare category error (`CONFLICT`), a
 * `TypeError`, a 5xx, a permission or a rate refusal is never a verdict.
 */
function isDomainRefusal(error: unknown): error is {
	code: string
	statusCode: number
} {
	if (!(error instanceof Error)) {
		return false
	}

	const { code, statusCode } = error as Error & {
		code?: unknown
		statusCode?: unknown
	}

	if (typeof code !== 'string') {
		return false
	}

	const isCatalogueCode = CATALOGUE_CODE.test(code)

	if (!isCatalogueCode || typeof statusCode !== 'number') {
		return false
	}

	const isClientError = statusCode >= 400 && statusCode < 500

	if (!isClientError) {
		return false
	}

	const isExcludedStatus = NOT_A_BUSINESS_RULE.has(statusCode)

	return !isExcludedStatus
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
	return (
		(typeof value === 'object' || typeof value === 'function') &&
		value !== null &&
		typeof (
			value as {
				then?: unknown
			}
		).then === 'function'
	)
}

/**
 * The verdict of each action, from the same guards the writes run
 * (`ARC-ERR-9`, `ENT-9`). Each guard is called: one that returns nothing is
 * `{ allowed: true, reason: null }`; one that throws a domain refusal is
 * `{ allowed: false, reason: <its code> }` — the code the write would throw,
 * so the reason a screen shows before the click is the error it would show
 * after it. Anything else a guard throws is rethrown: a bug, a permission
 * (`401`/`403`) or a rate (`429`) refusal is not a business verdict. A guard
 * that returns a value — `false` included — is refused: a guard refuses by
 * throwing, and a returned `false` would read as allowed.
 *
 * Guards are synchronous (`ENT-2`). A guard that needs data from outside the
 * entity takes it as an argument, and the use-case loads it first.
 *
 * @throws a guard's non-domain error, or when a guard returns anything but
 * `undefined` (a value, or a promise — whose rejection is then handled).
 *
 * @example
 * ```ts
 * get can() {
 *   return verdicts({
 *     cancel: () => this.checkIfCanCancel(),
 *     delete: () => this.checkIfCanDelete(),
 *   })
 * }
 * // { cancel: { allowed: false, reason: 'order.already_shipped' },
 * //   delete: { allowed: true, reason: null } }
 * ```
 */
export function verdicts<const T extends Record<string, () => void>>(
	guards: T,
): {
	[K in keyof T]: Verdict
} {
	const result: Record<string, Verdict> = {}

	for (const [verb, guard] of Object.entries(guards)) {
		let returned: unknown

		try {
			returned = guard()
		} catch (error) {
			const isRefusal = isDomainRefusal(error)

			if (!isRefusal) {
				throw error
			}

			result[verb] = {
				allowed: false,
				reason: error.code,
			}
			continue
		}

		const isPromise = isThenable(returned)

		if (isPromise) {
			// Its rejection would otherwise surface later as an unhandled one,
			// after the programming error below already said what is wrong.
			Promise.resolve(returned).catch(() => {})

			throw new Error(
				`[verdicts] the guard of '${verb}' returned a promise — a guard is synchronous (ENT-2): load what it needs in the use-case and pass it in`,
			)
		}

		if (returned !== undefined) {
			throw new Error(
				`[verdicts] the guard of '${verb}' returned ${JSON.stringify(returned) ?? String(returned)} — a guard returns nothing and refuses by throwing its catalogue error, so a returned \`false\` would read as allowed`,
			)
		}

		result[verb] = {
			allowed: true,
			reason: null,
		}
	}

	return result as {
		[K in keyof T]: Verdict
	}
}
