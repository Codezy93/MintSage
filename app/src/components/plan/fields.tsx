'use client'

import { useId } from 'react'
import { Field } from '@/components/ui/field'
import { Input, Select } from '@/components/ui/input'

export type FieldSpec = {
  key: string
  label: string
  type?: 'number' | 'date' | 'checkbox' | 'category' | 'text'
  options?: [string, string][]
  nullable?: boolean
  hint?: string
}

/** Uncontrolled inputs named by `key`; read back with `readFields`. */
export function Fields({ fields, values }: { fields: FieldSpec[]; values: Record<string, unknown> }) {
  const id = useId()
  return (
    <div className="grid gap-3" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))' }}>
      {fields.map((f) => {
        const value = values[f.key]
        const fieldId = id + f.key
        if (f.type === 'checkbox')
          return (
            <label key={f.key} className="flex min-h-11 cursor-pointer items-center gap-2.5 self-end text-sm font-medium">
              <input type="checkbox" name={f.key} defaultChecked={Boolean(value)} className="size-[18px] accent-mint" />
              {f.label}
            </label>
          )
        return (
          <Field key={f.key} label={f.label} hint={f.hint} htmlFor={fieldId} className="flex-none">
            {f.options ? (
              <Select id={fieldId} name={f.key} defaultValue={String(value ?? '')}>
                {f.options.map(([key, name]) => (
                  <option key={key} value={key}>
                    {name}
                  </option>
                ))}
              </Select>
            ) : (
              <Input
                id={fieldId}
                name={f.key}
                type={f.type === 'category' || !f.type ? 'text' : f.type}
                list={f.type === 'category' ? 'plan-categories' : undefined}
                step={f.type === 'number' ? 'any' : undefined}
                defaultValue={value === null || value === undefined ? '' : String(value)}
              />
            )}
          </Field>
        )
      })}
    </div>
  )
}

export function readFields(form: HTMLFormElement, fields: FieldSpec[]) {
  const data = new FormData(form)
  return Object.fromEntries(
    fields.map((f) => {
      const v = String(data.get(f.key) ?? '').trim()
      return [
        f.key,
        f.type === 'checkbox' ? data.has(f.key) : f.nullable && !v ? null : f.type === 'number' ? (v ? Number(v) : NaN) : v,
      ]
    })
  )
}

export const opts = (pairs: Record<string, string>): [string, string][] => Object.entries(pairs)
