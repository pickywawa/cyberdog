// A dialog described by its fields: formDialog(title, fields, okLabel) -> the values by field name, or null.
import { openDialog } from './dialogs'
import FormDialog from './FormDialog.vue'

export type FieldValue = string | boolean

/** [value, label, scope]: the scope (a team id, '' for personal) limits the option to that location */
export type SelectOption = readonly [value: string, label: string, scope?: string]

export interface FormField {
  name: string
  label: string
  type?: 'text' | 'password' | 'number' | 'checkbox' | 'select' | 'textarea' | 'folder'
  value?: string | number | boolean | null
  placeholder?: string
  options?: readonly SelectOption[]
  disabled?: boolean
  readOnly?: boolean
  rows?: number
  /** folder: the system dialog, from the current value */
  pick?: (current: string) => Promise<string | null | undefined>
  /** the tab of the dialog the field is on */
  tab?: string
  /** shown only for these values of the field named `type` */
  types?: readonly string[]
  /** shown only while the field when[0] has the value (or one of the values) when[1] */
  when?: readonly [string, string | readonly string[]]
  /** only editable when the location (field `teamId`) is this scope; forced on otherwise */
  requireScope?: string
  /** the first field: only its first characters are selected (a name without its extension) */
  selectEnd?: number
}

/** [key, label, icon] */
export type FormTab = readonly [key: string, label: string, icon: string]

export interface FormOptions {
  wide?: boolean
  tabs?: readonly FormTab[]
  cls?: string
  /** a button in the title grows the dialog to the window */
  expandable?: boolean
}

export type FormValues = Record<string, FieldValue>

export const whenMatches = (when: FormField['when'], value: unknown): boolean =>
  !when || (Array.isArray(when[1]) ? when[1].includes(value) : value === when[1])

export function initialValue(field: FormField): FieldValue {
  if (field.type === 'checkbox') return !!field.value
  return field.value == null ? '' : String(field.value)
}

export const formDialog = (
  title: string,
  fields: FormField[],
  okLabel: string,
  options: FormOptions = {},
): Promise<FormValues | null> => openDialog<FormValues>(FormDialog, { title, fields, okLabel, options })
