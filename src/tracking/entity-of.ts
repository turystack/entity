import { type ColumnsSchema, columnsOf } from '@/columns/columns.js'
import { TrackedEntity } from '@/tracking/tracked-entity.js'

/**
 * The base class of an entity, from its schema: every column the schema
 * declares is a field, typed by it, copied out of the row by the constructor
 * (`columnsOf`: the relations a read loaded stay out). The entity writes its
 * rules and nothing else.
 *
 * Do not declare a column again in the class: a field declared there starts
 * `undefined` after the base has filled it, and TypeScript refuses it
 * (TS2612).
 *
 * @example
 * ```ts
 * @Entity('sales.order')
 * export class Order extends EntityOf(orderSchema) {
 *   isPaid(): boolean {
 *     return this.status === 'paid'
 *   }
 * }
 *
 * new Order(row).status
 * ```
 */
export function EntityOf<TColumns extends object>(
	schema: ColumnsSchema<TColumns>,
): new (
	row: TColumns,
) => TColumns & TrackedEntity {
	class SchemaEntity extends TrackedEntity {
		constructor(row: TColumns) {
			super()
			Object.assign(this, columnsOf(schema, row))
		}
	}

	return SchemaEntity as unknown as new (
		row: TColumns,
	) => TColumns & TrackedEntity
}
