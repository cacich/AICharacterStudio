// Track original server values separately from the values displayed by a form (including defaults).
export function fieldDraft() {
  let displayed: Record<string,any> = {}
  let original: Record<string,any> = {}
  const copy = (v:any) => v === undefined ? undefined : JSON.parse(JSON.stringify(v))
  const same = (a:any,b:any) => JSON.stringify(a) === JSON.stringify(b)
  return {
    update(local:Record<string,any>, incoming:Record<string,any>, raw:Record<string,any>, reset=false) {
      const clean:Record<string,any> = {}
      for (const [key,value] of Object.entries(incoming)) {
        if (reset || !(key in displayed) || same(local[key],displayed[key]) || same(local[key],value)) {
          clean[key]=copy(value); displayed[key]=copy(value); original[key]=copy(raw[key]) ?? null
        }
      }
      return clean
    },
    patch(local:Record<string,any>) {
      const fields:Record<string,any>={}, expectedFields:Record<string,any>={}
      for (const key of Object.keys(displayed)) if (!same(local[key],displayed[key])) {
        fields[key]=local[key]; expectedFields[key]=original[key]
      }
      return {fields,expectedFields}
    },
  }
}
