'use client'

import { GripVertical, ImagePlus, Pencil, Plus, Trash2, UtensilsCrossed } from 'lucide-react'
import { Reorder, useDragControls } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { formatPrice } from '@/lib/menu'
import { useAdmin } from './admin-shell'
import { api, ApiError, inputToPence, penceToInput, useApi } from './api'
import { Badge, Button, Card, CardHeader, Chip, Drawer, EmptyState, ErrorNotice, Field, IconButton, Input, Modal, MoneyInput, PageHeader, Select, Skeleton, Switch, Tabs, Textarea, cn, useConfirm, useRun, useToast } from './ui'

type Category = { id: number; slug: string; name: string; sortOrder: number; isActive: boolean }
type Product = { id: number; categoryId: number; slug: string; name: string; description: string; pricePence: number; imageUrl: string | null; tag: string | null; calories: number | null; isActive: boolean; sortOrder: number }
type ProductFull = Product & { allergens: string[]; modifierGroupIds: number[] }
type Group = { id: number; name: string; minSelect: number; maxSelect: number; modifiers: Mod[] }
type Mod = { id: number; groupId: number; name: string; priceDeltaPence: number; isActive: boolean; sortOrder: number }

export const ALLERGEN_LABEL: Record<string, string> = {
  celery: 'Celery',
  cereals_gluten: 'Gluten (cereals)',
  crustaceans: 'Crustaceans',
  eggs: 'Eggs',
  fish: 'Fish',
  lupin: 'Lupin',
  milk: 'Milk',
  molluscs: 'Molluscs',
  mustard: 'Mustard',
  tree_nuts: 'Tree nuts',
  peanuts: 'Peanuts',
  sesame: 'Sesame',
  soya: 'Soya',
  sulphites: 'Sulphites',
}

const slugify = (s: string) =>
  s
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70)

/** A row you can drag by its handle. */
function DragRow<T>({ value, onDragEnd, children, className }: { value: T; onDragEnd: () => void; children: (handle: React.ReactNode) => React.ReactNode; className?: string }) {
  const controls = useDragControls()
  const handle = (
    <button type="button" onPointerDown={(e) => controls.start(e)} aria-label="Drag to reorder" className="grid size-8 shrink-0 cursor-grab touch-none place-items-center rounded-lg text-muted-foreground hover:bg-secondary active:cursor-grabbing">
      <GripVertical className="size-4" aria-hidden="true" />
    </button>
  )
  return (
    <Reorder.Item value={value} dragListener={false} dragControls={controls} onDragEnd={onDragEnd} className={className} whileDrag={{ scale: 1.02, boxShadow: '0 12px 30px rgba(0,0,0,.5)', zIndex: 10 }}>
      {children(handle)}
    </Reorder.Item>
  )
}

export function MenuManager() {
  const { can } = useAdmin()
  const [tab, setTab] = useState<'items' | 'options'>('items')
  return (
    <>
      <PageHeader title="Menu" subtitle="Everything on the website menu. Changes go live straight away." />
      <div className="mb-6">
        <Tabs value={tab} onChange={setTab} tabs={[{ id: 'items', label: 'Categories & items' }, { id: 'options', label: 'Option groups' }]} />
      </div>
      {tab === 'items' ? <ItemsTab canEdit={can('menu:edit')} /> : <OptionsTab />}
    </>
  )
}

// ─────────────────────────────────────────────────────────────────────────
// Categories & items
// ─────────────────────────────────────────────────────────────────────────

function ItemsTab({ canEdit }: { canEdit: boolean }) {
  const run = useRun()
  const confirm = useConfirm()
  const cats = useApi<{ categories: Category[] }>('/api/admin/categories')
  const prods = useApi<{ products: Product[] }>('/api/admin/products')
  const [catList, setCatList] = useState<Category[]>([])
  const [prodList, setProdList] = useState<Product[]>([])
  const [sel, setSel] = useState<number | null>(null)
  const [catModal, setCatModal] = useState<Category | 'new' | null>(null)
  const [editing, setEditing] = useState<Product | 'new' | null>(null)

  useEffect(() => {
    if (cats.data) setCatList(cats.data.categories)
  }, [cats.data])
  useEffect(() => {
    if (prods.data) setProdList(prods.data.products)
  }, [prods.data])
  useEffect(() => {
    if (sel === null && catList.length) setSel(catList[0].id)
  }, [catList, sel])

  const current = catList.find((c) => c.id === sel) ?? null
  const items = useMemo(() => prodList.filter((p) => p.categoryId === sel), [prodList, sel])
  const reloadAll = () => {
    cats.reload()
    prods.reload()
  }

  const saveCatOrder = () => run(() => api('/api/admin/categories/reorder', { method: 'PUT', body: { ids: catList.map((c) => c.id) } }))
  const saveProdOrder = () => sel && run(() => api('/api/admin/products/reorder', { method: 'PUT', body: { categoryId: sel, ids: items.map((p) => p.id) } }))

  const toggleProduct = async (p: Product, v: boolean) => {
    setProdList((l) => l.map((x) => (x.id === p.id ? { ...x, isActive: v } : x)))
    const r = await run(() => api(`/api/admin/products/${p.id}`, { method: 'PATCH', body: { isActive: v } }), v ? `${p.name} is on the menu` : `${p.name} hidden from the menu`)
    if (!r) prods.reload()
  }

  const delCategory = async (c: Category) => {
    const ok = await confirm({ title: `Delete “${c.name}”?`, message: 'The category must be empty. It disappears from the website menu.', confirmLabel: 'Delete category', danger: true })
    if (!ok) return
    const r = await run(() => api(`/api/admin/categories/${c.id}`, { method: 'DELETE' }), 'Category deleted')
    if (r !== undefined) {
      setSel(null)
      reloadAll()
    }
  }

  if (cats.error) return <ErrorNotice error={cats.error} onRetry={cats.reload} />
  if (!cats.data || !prods.data) return <div className="grid gap-6 xl:grid-cols-[300px_minmax(0,1fr)]"><Skeleton className="h-96" /><Skeleton className="h-96" /></div>

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[300px_minmax(0,1fr)]">
      <Card>
        <CardHeader title="Categories" actions={canEdit && <Button size="sm" icon={Plus} onClick={() => setCatModal('new')}>Add</Button>} />
        {catList.length === 0 ? (
          <EmptyState icon={UtensilsCrossed} title="No categories yet" text="Create one to start adding items." />
        ) : (
          <Reorder.Group axis="y" values={catList} onReorder={setCatList} className="max-h-72 space-y-1 overflow-y-auto p-2 xl:max-h-none">
            {catList.map((c) => (
              <DragRow key={c.id} value={c} onDragEnd={saveCatOrder} className={cn('rounded-xl', sel === c.id ? 'bg-secondary ring-1 ring-border' : 'hover:bg-secondary/50')}>
                {(handle) => (
                  <div className="flex items-center gap-1 pr-2">
                    {canEdit && handle}
                    <button type="button" onClick={() => setSel(c.id)} className="flex min-w-0 flex-1 items-center gap-2 py-2.5 pl-2 text-left">
                      <span className={cn('truncate font-semibold', !c.isActive && 'text-muted-foreground line-through')}>{c.name}</span>
                      <span className="text-xs text-muted-foreground tabular-nums">{prodList.filter((p) => p.categoryId === c.id).length}</span>
                    </button>
                    {canEdit && <IconButton icon={Pencil} label={`Edit ${c.name}`} onClick={() => setCatModal(c)} />}
                  </div>
                )}
              </DragRow>
            ))}
          </Reorder.Group>
        )}
      </Card>

      <Card>
        <CardHeader
          title={current?.name ?? 'Items'}
          subtitle={current ? `${items.length} item${items.length === 1 ? '' : 's'} · drag to reorder` : undefined}
          actions={
            canEdit &&
            current && (
              <>
                <Button size="sm" icon={Trash2} variant="ghost" onClick={() => delCategory(current)}>Delete category</Button>
                <Button size="sm" variant="primary" icon={Plus} onClick={() => setEditing('new')}>Add item</Button>
              </>
            )
          }
        />
        {items.length === 0 ? (
          <EmptyState icon={UtensilsCrossed} title="Nothing in this category" text="Add the first item." action={canEdit && current && <Button variant="primary" icon={Plus} onClick={() => setEditing('new')}>Add item</Button>} />
        ) : (
          <Reorder.Group axis="y" values={items} onReorder={(next) => setProdList((all) => [...all.filter((p) => p.categoryId !== sel), ...next])} className="divide-y divide-border/60">
            {items.map((p) => (
              <DragRow key={p.id} value={p} onDragEnd={saveProdOrder} className="bg-card">
                {(handle) => (
                  <div className="flex items-center gap-3 px-3 py-3">
                    {canEdit && handle}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {p.imageUrl ? <img src={p.imageUrl} alt="" className="size-14 shrink-0 rounded-xl object-cover" /> : <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-secondary text-muted-foreground"><ImagePlus className="size-5" /></span>}
                    <div className="min-w-0 flex-1">
                      <p className={cn('truncate font-semibold', !p.isActive && 'text-muted-foreground')}>{p.name}</p>
                      <p className="truncate text-sm text-muted-foreground">{p.description || 'No description'}</p>
                    </div>
                    {p.tag && <Badge tone="gold" className="hidden sm:inline-flex">{p.tag}</Badge>}
                    <span className="w-16 text-right font-semibold tabular-nums">{formatPrice(p.pricePence)}</span>
                    {canEdit && <Switch size="sm" checked={p.isActive} label={`${p.name} on menu`} onChange={(v) => toggleProduct(p, v)} />}
                    {canEdit && <IconButton icon={Pencil} label={`Edit ${p.name}`} onClick={() => setEditing(p)} />}
                  </div>
                )}
              </DragRow>
            ))}
          </Reorder.Group>
        )}
      </Card>

      <CategoryModal value={catModal} onClose={() => setCatModal(null)} onSaved={(c) => { reloadAll(); if (c) setSel(c.id) }} />
      <ProductDrawer value={editing} categories={catList} defaultCategory={sel} onClose={() => setEditing(null)} onSaved={reloadAll} />
    </div>
  )
}

function CategoryModal({ value, onClose, onSaved }: { value: Category | 'new' | null; onClose: () => void; onSaved: (c: Category | null) => void }) {
  const run = useRun()
  const [name, setName] = useState('')
  const [slug, setSlug] = useState('')
  const [touched, setTouched] = useState(false)
  const [active, setActive] = useState(true)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<ApiError | null>(null)
  const isNew = value === 'new'

  useEffect(() => {
    if (!value) return
    const c = value === 'new' ? null : value
    setName(c?.name ?? '')
    setSlug(c?.slug ?? '')
    setTouched(!!c)
    setActive(c?.isActive ?? true)
    setErr(null)
  }, [value])

  const save = async () => {
    setBusy(true)
    setErr(null)
    try {
      const body = { name, slug: slug || slugify(name), isActive: active }
      const saved = isNew ? await api<Category>('/api/admin/categories', { method: 'POST', body }) : await api<Category>(`/api/admin/categories/${(value as Category).id}`, { method: 'PATCH', body })
      onSaved(isNew ? saved : null)
      onClose()
    } catch (e) {
      setErr(e as ApiError)
    }
    setBusy(false)
  }
  void run

  return (
    <Modal open={!!value} onClose={onClose} title={isNew ? 'New category' : 'Edit category'} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!name.trim()} onClick={save}>Save</Button></>}>
      <div className="space-y-4">
        <Field label="Name" error={err?.fields?.name?.[0]}>
          <Input autoFocus value={name} onChange={(e) => { setName(e.target.value); if (!touched) setSlug(slugify(e.target.value)) }} placeholder="e.g. Burgers" />
        </Field>
        <Field label="URL name (slug)" hint="Used internally. Lowercase letters, numbers and dashes." error={err?.fields?.slug?.[0] ?? (err && !err.fields ? err.message : null)}>
          <Input value={slug} onChange={(e) => { setSlug(e.target.value); setTouched(true) }} />
        </Field>
        <div className="flex items-center justify-between rounded-xl bg-secondary/40 px-4 py-3">
          <span className="text-sm font-medium">Show on the website</span>
          <Switch checked={active} onChange={setActive} label="Show on the website" />
        </div>
      </div>
    </Modal>
  )
}

function ProductDrawer({ value, categories, defaultCategory, onClose, onSaved }: { value: Product | 'new' | null; categories: Category[]; defaultCategory: number | null; onClose: () => void; onSaved: () => void }) {
  const run = useRun()
  const toast = useToast()
  const confirm = useConfirm()
  const groups = useApi<{ modifierGroups: Group[] }>(value ? '/api/admin/modifier-groups' : null)
  const isNew = value === 'new'
  const id = value && value !== 'new' ? value.id : null
  const full = useApi<ProductFull>(id ? `/api/admin/products/${id}` : null)

  const [f, setF] = useState({ name: '', slug: '', description: '', price: '', categoryId: 0, tag: '', calories: '', imageUrl: '', isActive: true, allergens: [] as string[], groupIds: [] as number[] })
  const [slugTouched, setSlugTouched] = useState(false)
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [err, setErr] = useState<ApiError | null>(null)

  useEffect(() => {
    if (value === 'new') {
      setF({ name: '', slug: '', description: '', price: '', categoryId: defaultCategory ?? categories[0]?.id ?? 0, tag: '', calories: '', imageUrl: '', isActive: true, allergens: [], groupIds: [] })
      setSlugTouched(false)
      setErr(null)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value])
  useEffect(() => {
    const p = full.data
    if (!p || p.id !== id) return
    setF({ name: p.name, slug: p.slug, description: p.description, price: penceToInput(p.pricePence), categoryId: p.categoryId, tag: p.tag ?? '', calories: p.calories?.toString() ?? '', imageUrl: p.imageUrl ?? '', isActive: p.isActive, allergens: p.allergens, groupIds: p.modifierGroupIds })
    setSlugTouched(true)
    setErr(null)
  }, [full.data, id])

  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((s) => ({ ...s, [k]: v }))
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])
  const ready = isNew || (full.data && full.data.id === id)
  const pence = inputToPence(f.price)

  const upload = async (file: File) => {
    setUploading(true)
    try {
      const fd = new FormData()
      fd.append('file', file)
      const r = await fetch('/api/admin/uploads', { method: 'POST', body: fd })
      const j = await r.json().catch(() => null)
      if (!r.ok) throw new ApiError(r.status, j)
      set('imageUrl', j.url)
      toast.success('Image uploaded')
    } catch (e) {
      toast.error((e as Error).message)
    }
    setUploading(false)
  }

  const save = async () => {
    if (pence === null) return setErr(new ApiError(400, { error: { fields: { pricePence: ['Enter a price like 7.99'] }, message: 'Check the price' } }))
    setBusy(true)
    setErr(null)
    const body = {
      categoryId: f.categoryId,
      name: f.name,
      slug: f.slug || slugify(f.name),
      description: f.description,
      pricePence: pence,
      imageUrl: f.imageUrl.trim() || null,
      tag: f.tag.trim() || null,
      calories: f.calories.trim() ? Number(f.calories) : null,
      isActive: f.isActive,
      allergens: f.allergens,
      modifierGroupIds: f.groupIds,
    }
    try {
      await api(isNew ? '/api/admin/products' : `/api/admin/products/${id}`, { method: isNew ? 'POST' : 'PATCH', body })
      toast.success(isNew ? 'Item added' : 'Item saved')
      onSaved()
      onClose()
    } catch (e) {
      setErr(e as ApiError)
    }
    setBusy(false)
  }

  const del = async () => {
    const ok = await confirm({ title: `Delete “${f.name}”?`, message: 'It is removed from the menu. Past orders keep their record of it.', confirmLabel: 'Delete item', danger: true })
    if (!ok) return
    const r = await run(() => api(`/api/admin/products/${id}`, { method: 'DELETE' }), 'Item deleted')
    if (r !== undefined) {
      onSaved()
      onClose()
    }
  }

  const fe = (k: string) => err?.fields?.[k]?.[0] ?? null

  return (
    <Drawer
      open={!!value}
      onClose={onClose}
      title={isNew ? 'New item' : f.name || 'Edit item'}
      width="max-w-2xl"
      footer={
        <>
          {!isNew && <Button variant="danger" icon={Trash2} className="mr-auto" onClick={del}>Delete</Button>}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" loading={busy} disabled={!ready || !f.name.trim()} onClick={save}>{isNew ? 'Add item' : 'Save changes'}</Button>
        </>
      }
    >
      {!ready ? (
        <div className="space-y-3"><Skeleton className="h-12" /><Skeleton className="h-32" /><Skeleton className="h-12" /></div>
      ) : (
        <div className="space-y-6">
          {err && !err.fields && <p role="alert" className="rounded-xl bg-primary/15 px-4 py-3 text-sm text-red-200">{err.message}</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" error={fe('name')} className="sm:col-span-2">
              <Input value={f.name} onChange={(e) => { set('name', e.target.value); if (!slugTouched) set('slug', slugify(e.target.value)) }} placeholder="e.g. Double Smash Burger" />
            </Field>
            <Field label="Category" error={fe('categoryId')}>
              <Select value={f.categoryId} onChange={(e) => set('categoryId', Number(e.target.value))}>
                {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label="Price" error={fe('pricePence')}>
              <MoneyInput value={f.price} onChange={(e) => set('price', e.target.value)} placeholder="0.00" />
            </Field>
            <Field label="Description" error={fe('description')} className="sm:col-span-2" hint={`${f.description.length}/500`}>
              <Textarea value={f.description} onChange={(e) => set('description', e.target.value)} placeholder="Short and tasty — what’s in it?" />
            </Field>
            <Field label="Label (optional)" hint="Small badge, e.g. Spicy, New, Best seller" error={fe('tag')}>
              <Input value={f.tag} onChange={(e) => set('tag', e.target.value)} maxLength={30} />
            </Field>
            <Field label="Calories (optional)" error={fe('calories')}>
              <Input inputMode="numeric" value={f.calories} onChange={(e) => set('calories', e.target.value.replace(/\D/g, ''))} />
            </Field>
          </div>

          <div>
            <p className="mb-2 text-sm font-medium">Photo</p>
            <div className="flex items-center gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {f.imageUrl ? <img src={f.imageUrl} alt="" className="size-24 rounded-2xl object-cover" /> : <span className="grid size-24 place-items-center rounded-2xl border border-dashed border-border text-muted-foreground"><ImagePlus className="size-7" /></span>}
              <div className="space-y-2">
                <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-xl border border-border bg-secondary/60 px-4 text-sm font-semibold hover:bg-secondary">
                  {uploading ? 'Uploading…' : 'Upload photo'}
                  <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={uploading} onChange={(e) => { const file = e.target.files?.[0]; if (file) upload(file); e.target.value = '' }} />
                </label>
                {f.imageUrl && <Button size="sm" variant="ghost" onClick={() => set('imageUrl', '')}>Remove</Button>}
                <p className="text-xs text-muted-foreground">JPG, PNG or WebP, up to 2 MB.</p>
              </div>
            </div>
            {fe('imageUrl') && <p className="mt-1 text-xs text-red-300">{fe('imageUrl')}</p>}
          </div>

          <div>
            <p className="mb-1 text-sm font-medium">Allergens</p>
            <p className="mb-2 text-xs text-muted-foreground">Tick everything this item contains. This is shown to customers — it’s a legal requirement, so keep it accurate.</p>
            <div className="flex flex-wrap gap-2">
              {Object.entries(ALLERGEN_LABEL).map(([k, label]) => <Chip key={k} active={f.allergens.includes(k)} onClick={() => set('allergens', toggle(f.allergens, k))}>{label}</Chip>)}
            </div>
          </div>

          <div>
            <p className="mb-1 text-sm font-medium">Choices & extras</p>
            <p className="mb-2 text-xs text-muted-foreground">Which option groups customers pick from for this item (sizes, sauces, add-ons…). Edit groups in the “Option groups” tab.</p>
            {!groups.data ? <Skeleton className="h-10" /> : groups.data.modifierGroups.length === 0 ? <p className="text-sm text-muted-foreground">No option groups yet.</p> : (
              <div className="flex flex-wrap gap-2">
                {groups.data.modifierGroups.map((g) => <Chip key={g.id} active={f.groupIds.includes(g.id)} onClick={() => set('groupIds', toggle(f.groupIds, g.id))}>{g.name}</Chip>)}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between rounded-xl bg-secondary/40 px-4 py-3">
            <div>
              <p className="text-sm font-medium">Show on the website</p>
              <p className="text-xs text-muted-foreground">Turn off to hide it without deleting.</p>
            </div>
            <Switch checked={f.isActive} onChange={(v) => set('isActive', v)} label="Show on the website" />
          </div>
          <Field label="URL name (slug)" hint="Internal. Set automatically from the name." error={fe('slug')}>
            <Input value={f.slug} onChange={(e) => { set('slug', e.target.value); setSlugTouched(true) }} />
          </Field>
        </div>
      )}
    </Drawer>
  )
}

// ─────────────────────────────────────────────────────────────────────────
// Option groups
// ─────────────────────────────────────────────────────────────────────────

function OptionsTab() {
  const { can } = useAdmin()
  const canEdit = can('menu:edit')
  const run = useRun()
  const confirm = useConfirm()
  const { data, error, reload } = useApi<{ modifierGroups: Group[] }>('/api/admin/modifier-groups')
  const [modal, setModal] = useState<Group | 'new' | null>(null)

  if (error) return <ErrorNotice error={error} onRetry={reload} />
  if (!data) return <Skeleton className="h-64" />

  const delGroup = async (g: Group) => {
    const ok = await confirm({ title: `Delete “${g.name}”?`, message: 'It is removed from every item that uses it.', confirmLabel: 'Delete group', danger: true })
    if (ok && (await run(() => api(`/api/admin/modifier-groups/${g.id}`, { method: 'DELETE' }), 'Group deleted')) !== undefined) reload()
  }

  return (
    <>
      <div className="mb-4 flex justify-end">{canEdit && <Button variant="primary" icon={Plus} onClick={() => setModal('new')}>New option group</Button>}</div>
      {data.modifierGroups.length === 0 ? (
        <Card><EmptyState icon={UtensilsCrossed} title="No option groups" text="Option groups are things like “Choose your size” or “Extra toppings”." /></Card>
      ) : (
        <div className="grid gap-5 xl:grid-cols-2">
          {data.modifierGroups.map((g) => (
            <Card key={g.id}>
              <CardHeader
                title={g.name}
                subtitle={g.minSelect === 0 ? `Optional · up to ${g.maxSelect}` : g.minSelect === g.maxSelect ? `Choose ${g.maxSelect}` : `Choose ${g.minSelect}–${g.maxSelect}`}
                actions={canEdit && <><IconButton icon={Pencil} label="Edit group" onClick={() => setModal(g)} /><IconButton icon={Trash2} label="Delete group" onClick={() => delGroup(g)} /></>}
              />
              <div className="divide-y divide-border/60">
                {g.modifiers.map((m) => <ModRow key={m.id} mod={m} canEdit={canEdit} onChanged={reload} />)}
                {canEdit && <NewModRow groupId={g.id} onAdded={reload} />}
              </div>
            </Card>
          ))}
        </div>
      )}
      <GroupModal value={modal} onClose={() => setModal(null)} onSaved={reload} />
    </>
  )
}

function ModRow({ mod, canEdit, onChanged }: { mod: Mod; canEdit: boolean; onChanged: () => void }) {
  const run = useRun()
  const [name, setName] = useState(mod.name)
  const [price, setPrice] = useState(penceToInput(mod.priceDeltaPence))
  useEffect(() => { setName(mod.name); setPrice(penceToInput(mod.priceDeltaPence)) }, [mod])
  const dirty = name !== mod.name || inputToPence(price) !== mod.priceDeltaPence
  const pence = inputToPence(price)
  return (
    <div className="flex items-center gap-2 px-4 py-2.5">
      <Input value={name} onChange={(e) => setName(e.target.value)} disabled={!canEdit} className="h-9 flex-1" aria-label="Option name" />
      <MoneyInput value={price} onChange={(e) => setPrice(e.target.value)} disabled={!canEdit} className="h-9 w-24" aria-label="Extra price" />
      {canEdit && dirty && <Button size="sm" variant="primary" disabled={!name.trim() || pence === null} onClick={async () => { if ((await run(() => api(`/api/admin/modifiers/${mod.id}`, { method: 'PATCH', body: { name, priceDeltaPence: pence } }), 'Saved')) !== undefined) onChanged() }}>Save</Button>}
      {canEdit && <Switch size="sm" checked={mod.isActive} label={`${mod.name} available`} onChange={async (v) => { if ((await run(() => api(`/api/admin/modifiers/${mod.id}`, { method: 'PATCH', body: { isActive: v } }))) !== undefined) onChanged() }} />}
      {canEdit && <IconButton icon={Trash2} label="Delete option" onClick={async () => { if ((await run(() => api(`/api/admin/modifiers/${mod.id}`, { method: 'DELETE' }), 'Option deleted')) !== undefined) onChanged() }} />}
    </div>
  )
}

function NewModRow({ groupId, onAdded }: { groupId: number; onAdded: () => void }) {
  const run = useRun()
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const pence = price.trim() ? inputToPence(price) : 0
  const add = async () => {
    if (!name.trim() || pence === null) return
    if ((await run(() => api('/api/admin/modifiers', { method: 'POST', body: { groupId, name, priceDeltaPence: pence } }))) !== undefined) {
      setName('')
      setPrice('')
      onAdded()
    }
  }
  return (
    <form className="flex items-center gap-2 bg-secondary/20 px-4 py-2.5" onSubmit={(e) => { e.preventDefault(); add() }}>
      <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Add an option…" className="h-9 flex-1" aria-label="New option name" />
      <MoneyInput value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0.00" className="h-9 w-24" aria-label="New option price" />
      <Button type="submit" size="sm" icon={Plus} disabled={!name.trim() || pence === null}>Add</Button>
    </form>
  )
}

function GroupModal({ value, onClose, onSaved }: { value: Group | 'new' | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState('')
  const [min, setMin] = useState(0)
  const [max, setMax] = useState(1)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<ApiError | null>(null)
  const isNew = value === 'new'
  useEffect(() => {
    if (!value) return
    const g = value === 'new' ? null : value
    setName(g?.name ?? ''); setMin(g?.minSelect ?? 0); setMax(g?.maxSelect ?? 1); setErr(null)
  }, [value])
  const save = async () => {
    setBusy(true)
    setErr(null)
    try {
      await api(isNew ? '/api/admin/modifier-groups' : `/api/admin/modifier-groups/${(value as Group).id}`, { method: isNew ? 'POST' : 'PATCH', body: { name, minSelect: min, maxSelect: max } })
      onSaved()
      onClose()
    } catch (e) {
      setErr(e as ApiError)
    }
    setBusy(false)
  }
  return (
    <Modal open={!!value} onClose={onClose} title={isNew ? 'New option group' : 'Edit option group'} footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" loading={busy} disabled={!name.trim()} onClick={save}>Save</Button></>}>
      <div className="space-y-4">
        <Field label="Name" error={err?.fields?.name?.[0]}><Input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Choose your size" /></Field>
        <div className="grid grid-cols-2 gap-4">
          <Field label="Customer must pick at least" hint="0 = optional" error={err?.fields?.minSelect?.[0]}><Input type="number" min={0} max={20} value={min} onChange={(e) => setMin(Number(e.target.value))} /></Field>
          <Field label="…and at most" error={err?.fields?.maxSelect?.[0]}><Input type="number" min={1} max={20} value={max} onChange={(e) => setMax(Number(e.target.value))} /></Field>
        </div>
        {err && !err.fields && <p className="text-sm text-red-300">{err.message}</p>}
      </div>
    </Modal>
  )
}
