import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, deleteCategoryWithData, updateCategory } from '@/db/database';
import { CATEGORY_COLOR_PALETTE } from '@/db/seed';
import type { CategoryRecord, TransactionType } from '@/db/types';
import { showToast } from '@/lib/toast';

const EMOJI_GRAPHEME_RE =
  /(?:\p{Extended_Pictographic}|\p{Regional_Indicator}{2}|[#*0-9]\uFE0F?\u20E3)/u;

function extractSingleEmoji(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const SegmenterCtor = (
    Intl as unknown as {
      Segmenter?: new (
        locale?: string,
        opts?: { granularity: 'grapheme' },
      ) => { segment: (s: string) => Iterable<{ segment: string }> };
    }
  ).Segmenter;

  const graphemes = SegmenterCtor
    ? Array.from(new SegmenterCtor(undefined, { granularity: 'grapheme' }).segment(trimmed)).map(
        (s) => s.segment,
      )
    : Array.from(trimmed);

  // Use the last entered emoji so typing a new emoji replaces the existing one seamlessly
  for (let i = graphemes.length - 1; i >= 0; i--) {
    const g = graphemes[i]!;
    if (EMOJI_GRAPHEME_RE.test(g)) return g;
  }
  return '';
}

export function CategoriesSection() {
  const [tab, setTab] = useState<TransactionType>('expense');
  const categories = useLiveQuery(() => db.categories.orderBy('sortOrder').toArray(), [], []);
  const transactions = useLiveQuery(() => db.transactions.toArray(), [], []);

  const [editSheetOpen, setEditSheetOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<CategoryRecord | null>(null);
  const [name, setName] = useState('');
  const [icon, setIcon] = useState('');
  const [color, setColor] = useState(CATEGORY_COLOR_PALETTE[0]!);

  const [deletingCat, setDeletingCat] = useState<CategoryRecord | null>(null);

  const visibleCats = categories.filter((c) => c.type === tab);

  const openNew = () => {
    setEditingCat(null);
    setName('');
    setIcon('');
    setColor(CATEGORY_COLOR_PALETTE[visibleCats.length % CATEGORY_COLOR_PALETTE.length]!);
    setEditSheetOpen(true);
  };

  const openEdit = (cat: CategoryRecord) => {
    setEditingCat(cat);
    setName(cat.name);
    setIcon(extractSingleEmoji(cat.icon));
    setColor(cat.color);
    setEditSheetOpen(true);
  };

  const handleIconChange = (val: string) => {
    if (!val) {
      setIcon('');
      return;
    }
    const single = extractSingleEmoji(val);
    if (single) {
      setIcon(single);
    }
  };

  const handleSave = async () => {
    const trimmed = name.trim();
    const validEmoji = extractSingleEmoji(icon);
    if (!trimmed) {
      showToast('Name required', 'error');
      return;
    }
    if (!validEmoji) {
      showToast('Enter one emoji', 'error');
      return;
    }

    if (editingCat) {
      await updateCategory(editingCat.id, {
        name: trimmed,
        icon: validEmoji,
        color,
      });
      showToast('Category updated');
    } else {
      const slug =
        trimmed
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '') || 'cat';
      await db.categories.add({
        id: `${tab === 'income' ? 'inc-' : ''}${slug}-${crypto.randomUUID().slice(0, 6)}`,
        type: tab,
        name: trimmed,
        icon: validEmoji,
        color,
        sortOrder: categories.length + 1,
      });
      showToast('Category added');
    }
    setEditSheetOpen(false);
  };

  const affectedTxCount = deletingCat
    ? transactions.filter((t) => t.categoryId === deletingCat.id).length
    : 0;

  const handleConfirmDelete = async () => {
    if (!deletingCat) return;
    const res = await deleteCategoryWithData(deletingCat.id);
    showToast(`Deleted ${deletingCat.name} (${res.deletedTransactions} rows)`);
    setDeletingCat(null);
  };

  return (
    <div className="set-card">
      <div className="set-head">
        <span className="set-title">Categories</span>
        <button type="button" className="set-btn" onClick={openNew}>
          ＋ Add
        </button>
      </div>

      <div className="acat-type-tog" style={{ marginBottom: 8 }}>
        <button
          type="button"
          className={`acat-tbtn${tab === 'expense' ? ' on exp' : ''}`}
          onClick={() => setTab('expense')}
        >
          Expense
        </button>
        <button
          type="button"
          className={`acat-tbtn${tab === 'income' ? ' on inc' : ''}`}
          onClick={() => setTab('income')}
        >
          Income
        </button>
      </div>

      {visibleCats.map((cat) => {
        const count = transactions.filter((t) => t.categoryId === cat.id).length;
        return (
          <div key={cat.id} className="set-row">
            <div>
              <div className="set-label">
                {cat.icon} {cat.name}
              </div>
              <div className="set-sub">{count} entries</div>
            </div>
            <div className="set-actions">
              <button
                type="button"
                className="ico-btn"
                onClick={() => openEdit(cat)}
                aria-label={`Edit ${cat.name}`}
              >
                ✎
              </button>
              <button
                type="button"
                className="ico-btn dan"
                onClick={() => setDeletingCat(cat)}
                aria-label={`Delete ${cat.name}`}
              >
                ✕
              </button>
            </div>
          </div>
        );
      })}

      {editSheetOpen && (
        <div
          className="overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditSheetOpen(false);
          }}
        >
          <div className="sheet">
            <div className="shh" />
            <div className="sht">{editingCat ? 'Edit Category' : 'New Category'}</div>

            <div className="shrow">
              <div className="shf">
                <label htmlFor="cat-ico">Icon (1 emoji)</label>
                <input
                  id="cat-ico"
                  value={icon}
                  onChange={(e) => handleIconChange(e.target.value)}
                  placeholder="🍜"
                  style={{ textAlign: 'center', fontSize: 20 }}
                />
              </div>
              <div className="shf">
                <label htmlFor="cat-name">Name</label>
                <input
                  id="cat-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Groceries"
                />
              </div>
            </div>

            <div className="shf">
              <label>Color</label>
              <div className="swatch-row">
                {CATEGORY_COLOR_PALETTE.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`swatch${color === c ? ' on' : ''}`}
                    style={{ background: c }}
                    onClick={() => setColor(c)}
                    aria-label={c}
                  />
                ))}
              </div>
            </div>

            <button type="button" className="shbtn" onClick={handleSave}>
              Save
            </button>
          </div>
        </div>
      )}

      {deletingCat && (
        <div
          className="overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDeletingCat(null);
          }}
        >
          <div className="sheet">
            <div className="shh" />
            <div className="sht">
              Delete {deletingCat.icon} {deletingCat.name}?
            </div>

            <div className="del-warn">
              This will permanently delete <strong>{affectedTxCount} transaction(s)</strong> and any
              limits or fixed rules in this category.
            </div>

            <button type="button" className="shdan" onClick={handleConfirmDelete}>
              Delete
            </button>
            <button type="button" className="shgho" onClick={() => setDeletingCat(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
