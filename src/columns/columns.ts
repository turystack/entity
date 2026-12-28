/**
 * What `columnsOf` reads of an object schema: its `shape`, whose keys are the
 * columns, and the type it parses to. A zod 4 `z.object(...)` is one as it
 * is — `_zod.output` is the type `z.infer` reads — so the package depends on
 * no schema library.
 */
export type ColumnsSchema<TColumns extends object> = {
	readonly _zod: {
		readonly output: TColumns
	}
	readonly shape: object
}

/**
 * The columns an entity schema declares, out of a row that may carry more.
 * An entity copies these and nothing else: the relations a read loaded with
 * `with` are set on it by the repository, and one already copied would
 * collide with them.
 *
 * ```ts
 * constructor(row: User) {
 *   super()
 *   Object.assign(this, columnsOf(userSchema, row))
 * }
 * ```
 *
 * A column the row lacks comes out `undefined`, never dropped: the entity has
 * every field its schema names.
 */
export function columnsOf<TColumns extends object>(
	schema: ColumnsSchema<TColumns>,
	row: NoInfer<TColumns>,
): TColumns {
	const values = row as Record<string, unknown>

	return Object.fromEntries(
		Object.keys(schema.shape).map((column) => [
			column,
			values[column],
		]),
	) as TColumns
}
