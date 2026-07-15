import { useState, useEffect } from "react";

// ------------------------------------------------------------------
// Budget app — v5 prototype
// New in this version:
//  - Everything is to the penny (2-decimal display, cent-precise entry).
//  - Categories are fully editable: rename, add, delete.
//  - A category's suggested range shows only while its name matches the
//    original guideline; rename it and the suggestion hides.
// Data still lives in memory (clears on refresh).
// Guideline sources: Bureau of Labor Statistics, American
// Demographics, Money, The Wall Street Journal.
// ------------------------------------------------------------------

const HOUSEHOLDS = [
  "Student",
  "Working single (no dependents)",
  "Couple (children under 18)",
  "Single parent (young children)",
  "Parents (children over 18 in college)",
  "Couple (over 55, no dependents)",
];

// [low, high] = suggested percent of after-tax income. Column order
// matches HOUSEHOLDS.
const GUIDE = [
  { key: "Housing", color: "#3E6E64",
    ranges: [[0,25],[30,35],[25,35],[20,30],[25,30],[25,35]] },
  { key: "Transportation", color: "#4A6FA5",
    ranges: [[5,10],[15,20],[15,20],[10,18],[12,18],[10,18]] },
  { key: "Food", color: "#C77D48",
    ranges: [[15,20],[15,25],[15,25],[13,20],[15,20],[18,25]] },
  { key: "Clothing", color: "#B0654F",
    ranges: [[5,12],[5,15],[5,10],[5,10],[4,8],[4,8]] },
  { key: "Personal & health care", color: "#5B9279",
    ranges: [[3,5],[3,5],[4,10],[8,12],[4,6],[6,12]] },
  { key: "Entertainment & rec", color: "#C05780",
    ranges: [[5,10],[5,10],[4,8],[4,8],[6,10],[5,8]] },
  { key: "Reading & education", color: "#7A6BB0",
    ranges: [[10,30],[2,4],[3,5],[3,5],[6,12],[2,4]] },
  { key: "Insurance & pension", color: "#4C7A8A",
    ranges: [[0,5],[4,8],[5,9],[5,9],[4,7],[6,8]] },
  { key: "Gifts & donations", color: "#C99A3E",
    ranges: [[4,6],[5,8],[3,5],[3,5],[4,8],[3,5]] },
  { key: "Savings", color: "#2E8B6F",
    ranges: [[5,10],[4,15],[5,10],[5,8],[2,4],[3,5]] },
];

const SAVINGS_KEY = "Savings";
const PALETTE = ["#6E8B3D","#A65B4B","#5A7DA8","#9B6FB0","#3F8F86","#C58A2E","#7C6F64"];
const mid = ([lo, hi]) => (lo + hi) / 2;

// Seed categories from the midpoint of each range, scaled so the plan
// totals exactly 100% of income while keeping guideline proportions.
const seedCategories = (hh) => {
  const mids = GUIDE.map((g) => mid(g.ranges[hh]));
  const sum = mids.reduce((a, b) => a + b, 0);
  const f = sum > 0 ? 100 / sum : 0;
  return GUIDE.map((g, i) => ({
    id: "g-" + g.key,
    name: g.key,
    guidelineName: g.key,
    color: g.color,
    range: g.ranges[hh],
    pct: mids[i] * f,
  }));
};

const okNum = (v) => /^\d*\.?\d*$/.test(v);
const fmtPct = (n) => {
  const r = Math.round(n * 10) / 10;
  return r % 1 === 0 ? r.toFixed(0) : r.toFixed(1);
};
const money = (n) => {
  const neg = n < 0;
  const s = Math.abs(n).toLocaleString("en-US", {
    style: "currency", currency: "USD",
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
  return neg ? `-${s}` : s;
};

const monthLabel = new Date().toLocaleDateString("en-US", {
  month: "long", year: "numeric",
});

const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const STORAGE_KEY = "budget-app-v1";
function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const d = JSON.parse(raw);
    if (Array.isArray(d.expenses)) {
      d.expenses = d.expenses.map((e) => ({ ...e, date: new Date(e.date) }));
    }
    return d;
  } catch {
    return null;
  }
}
const saved = loadState();

export default function BudgetApp() {
  const [tab, setTab] = useState("track");

  const [incomeStr, setIncomeStr] = useState(saved?.incomeStr ?? "");
  const income = Math.max(parseFloat(incomeStr) || 0, 0);

  const [household, setHousehold] = useState(saved?.household ?? null);
  const [categories, setCategories] = useState(saved?.categories ?? []);
  const [changingSituation, setChangingSituation] = useState(false);

  const [stability, setStability] = useState(saved?.stability ?? "stable");
  const [efStart, setEfStart] = useState(saved?.efStart ?? "");

  const [expenses, setExpenses] = useState(saved?.expenses ?? []);
  const [amountDraft, setAmountDraft] = useState("");
  const [selectedCatId, setSelectedCatId] = useState(saved?.selectedCatId ?? "g-Food");
  const [noteDraft, setNoteDraft] = useState("");

  // Save to this device whenever anything meaningful changes.
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        incomeStr, household, categories, stability, efStart, expenses, selectedCatId,
      }));
    } catch (err) {
      // storage full or unavailable — fail quietly
    }
  }, [incomeStr, household, categories, stability, efStart, expenses, selectedCatId]);

  // edit buffer so numeric fields type freely (incl. decimals)
  const [buf, setBuf] = useState(null); // {id, field, val}
  const bufVal = (id, field, fallback) =>
    buf && buf.id === id && buf.field === field ? buf.val : fallback;

  const catById = Object.fromEntries(categories.map((c) => [c.id, c]));

  const cats = categories.map((c) => {
    const spent = expenses
      .filter((e) => e.categoryId === c.id)
      .reduce((s, e) => s + e.amount, 0);
    const goalAmt = income > 0 ? (income * c.pct) / 100 : 0;
    return { ...c, spent, goalAmt };
  });

  const totalSpent = expenses.reduce((s, e) => s + e.amount, 0);
  const left = income - totalSpent;
  const pctSpent = income > 0 ? Math.min(totalSpent / income, 1) : 0;
  const over = income > 0 && left < 0;

  const allocatedPct = categories.reduce((s, c) => s + (c.pct || 0), 0);
  const allocatedAmt = (income * allocatedPct) / 100;
  const toAssignPct = 100 - allocatedPct;
  const allocState =
    allocatedPct > 100.05 ? "over" : allocatedPct >= 99.95 ? "done" : "under";

  const withGoal = cats.filter((c) => c.goalAmt > 0);
  const overCount = withGoal.filter((c) => c.spent > c.goalAmt).length;

  // Emergency fund
  const savingsCat = categories.find((c) => c.guidelineName === SAVINGS_KEY);
  const savingsPct = savingsCat ? savingsCat.pct : 0;
  const savingsGoalAmt = income > 0 ? (income * savingsPct) / 100 : 0;
  const monthlyExpenses = Math.max(income - savingsGoalAmt, 0);
  const efMonths = stability === "variable" ? 6 : 3;
  const efTarget = efMonths * monthlyExpenses;
  const savedFromLogs = savingsCat
    ? expenses.filter((e) => e.categoryId === savingsCat.id)
        .reduce((s, e) => s + e.amount, 0)
    : 0;
  const efSaved = (parseFloat(efStart) || 0) + savedFromLogs;
  const efPct = efTarget > 0 ? Math.min(efSaved / efTarget, 1) : 0;
  const monthsCovered = monthlyExpenses > 0 ? efSaved / monthlyExpenses : 0;
  const efFunded = efTarget > 0 && efSaved >= efTarget;

  const changeHousehold = (i) => {
    if (i === household) { setChangingSituation(false); return; }
    setHousehold(i);
    setCategories(seedCategories(i));
    setChangingSituation(false);
  };
  const resetCategories = () => setCategories(seedCategories(household));

  const setCatName = (id, name) =>
    setCategories(categories.map((c) => (c.id === id ? { ...c, name } : c)));
  const setCatPct = (id, val) => {
    const v = parseFloat(val);
    setCategories(categories.map((c) =>
      c.id === id ? { ...c, pct: isNaN(v) || v < 0 ? 0 : v } : c));
  };
  const setCatAmt = (id, val) => {
    if (income <= 0) return;
    const v = parseFloat(val);
    const pct = isNaN(v) || v < 0 ? 0 : (v / income) * 100;
    setCategories(categories.map((c) => (c.id === id ? { ...c, pct } : c)));
  };
  const addCategory = () => {
    const usedCustom = categories.filter((c) => !c.guidelineName).length;
    setCategories([...categories, {
      id: "c-" + uid(), name: "", guidelineName: null,
      color: PALETTE[usedCustom % PALETTE.length], range: null, pct: 0,
    }]);
  };
  const deleteCategory = (id) =>
    setCategories(categories.filter((c) => c.id !== id));
  const assignRemainderToSavings = () => {
    if (!savingsCat || toAssignPct <= 0) return;
    setCategories(categories.map((c) =>
      c.id === savingsCat.id ? { ...c, pct: c.pct + toAssignPct } : c));
  };

  const selCat = categories.find((c) => c.id === selectedCatId) || categories[0];
  const addExpense = () => {
    const v = parseFloat(amountDraft);
    if (isNaN(v) || v <= 0 || !selCat) return;
    setExpenses([
      { id: uid(), amount: v, categoryId: selCat.id,
        categoryName: selCat.name, note: noteDraft.trim(), date: new Date() },
      ...expenses,
    ]);
    setAmountDraft(""); setNoteDraft("");
  };
  const removeExpense = (id) => setExpenses(expenses.filter((e) => e.id !== id));

  const statusOf = (c) => {
    if (c.goalAmt <= 0) return "none";
    const r = c.spent / c.goalAmt;
    if (r > 1) return "over";
    if (r > 0.8) return "warn";
    return "ok";
  };
  const statusColor = {
    ok: "var(--good)", warn: "var(--warn)", over: "var(--over)", none: "#B8BCB6",
  };
  const showSugg = (c) => c.range && c.guidelineName && c.name === c.guidelineName;

  return (
    <div className="ba-root">
      <style>{css}</style>
      <div className="ba-col">
        <header className="ba-header">
          <div>
            <div className="ba-eyebrow">This month</div>
            <h1 className="ba-title">{monthLabel}</h1>
          </div>
          <div className="ba-count">
            {expenses.length} {expenses.length === 1 ? "expense" : "expenses"}
          </div>
        </header>

        <div className="ba-tabs" role="tablist">
          <button className={tab === "track" ? "is-active" : ""}
            onClick={() => setTab("track")}>Track</button>
          <button className={tab === "plan" ? "is-active" : ""}
            onClick={() => setTab("plan")}>Plan</button>
        </div>

        {tab === "track" && (
          <>
            <section className={`ba-hero ${over ? "is-over" : ""}`}>
              <div className="ba-hero-label">
                {over ? "Over budget by" : "Left to spend"}
              </div>
              {income > 0 ? (
                <div className="ba-hero-figure">{money(over ? -left : left)}</div>
              ) : (
                <button className="ba-hero-cta" onClick={() => setTab("plan")}>
                  Set your income in Plan →
                </button>
              )}
              {income > 0 && (
                <>
                  <div className="ba-bar">
                    <div className="ba-bar-fill" style={{
                      width: `${pctSpent * 100}%`,
                      background: over ? "var(--over)" : "var(--good)",
                    }} />
                  </div>
                  <div className="ba-hero-stats">
                    <span>{money(totalSpent)} spent</span>
                    <span className="ba-dot">·</span>
                    <span>{money(income)} income</span>
                    {overCount > 0 && (
                      <span className="ba-over-chip">{overCount} over goal</span>
                    )}
                  </div>
                </>
              )}
            </section>

            {(withGoal.length > 0 || totalSpent > 0) && (
              <section className="ba-section">
                <div className="ba-eyebrow">How you're tracking</div>
                <div className="ba-cats">
                  {cats.filter((c) => c.goalAmt > 0 || c.spent > 0).map((c) => {
                    const st = statusOf(c);
                    const fill = c.goalAmt > 0
                      ? Math.min(c.spent / c.goalAmt, 1) * 100
                      : (c.spent > 0 ? 100 : 0);
                    return (
                      <div key={c.id} className="ba-cat">
                        <div className="ba-cat-top">
                          <span className="ba-cat-name">
                            <span className="ba-swatch" style={{ background: c.color }} />
                            {c.name.trim() || "Untitled"}
                          </span>
                          <span className="ba-cat-amt">
                            {money(c.spent)}
                            <span className="ba-cat-goal">
                              {c.goalAmt > 0 ? ` / ${money(c.goalAmt)}` : " · no goal"}
                            </span>
                          </span>
                        </div>
                        <div className="ba-cat-bar">
                          <div className="ba-cat-fill" style={{
                            width: `${fill}%`, background: statusColor[st],
                          }} />
                        </div>
                        {c.goalAmt > 0 && (
                          <div className="ba-cat-note" style={{
                            color: st === "over" ? "var(--over)" : "var(--muted)",
                          }}>
                            {c.spent > c.goalAmt
                              ? `${money(c.spent - c.goalAmt)} over`
                              : `${money(c.goalAmt - c.spent)} left`}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            <section className="ba-section ba-add">
              <div className="ba-eyebrow">Add an expense</div>
              {categories.length === 0 ? (
                <div className="ba-empty">
                  Set up your categories in Plan first, then come back to log expenses.
                </div>
              ) : (
                <>
                  <div className="ba-amount-row">
                    <span className="ba-currency">$</span>
                    <input className="ba-amount-input" inputMode="decimal" placeholder="0.00"
                      value={amountDraft}
                      onChange={(e) => okNum(e.target.value) && setAmountDraft(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && addExpense()} />
                  </div>
                  <div className="ba-chips">
                    {categories.map((c) => (
                      <button key={c.id}
                        className={`ba-chip ${selectedCatId === c.id ? "is-active" : ""}`}
                        style={selectedCatId === c.id
                          ? { borderColor: c.color, color: c.color } : undefined}
                        onClick={() => setSelectedCatId(c.id)}>
                        {c.name.trim() || "Untitled"}
                      </button>
                    ))}
                  </div>
                  <input className="ba-note-input"
                    placeholder="Note (optional) — e.g. groceries at HEB"
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && addExpense()} />
                  <button className="ba-add-btn" onClick={addExpense}
                    disabled={!(parseFloat(amountDraft) > 0) || !selCat}>
                    Add expense
                  </button>
                </>
              )}
            </section>

            <section className="ba-section">
              <div className="ba-eyebrow">Recent</div>
              {expenses.length === 0 ? (
                <div className="ba-empty">
                  Nothing yet. Add your first expense to see where the month is going.
                </div>
              ) : (
                <ul className="ba-list">
                  {expenses.map((e) => {
                    const c = catById[e.categoryId];
                    const label = c ? (c.name.trim() || "Untitled")
                      : (e.categoryName || "Category");
                    return (
                      <li key={e.id} className="ba-row">
                        <span className="ba-swatch"
                          style={{ background: c ? c.color : "#9AA0A6" }} />
                        <div className="ba-row-main">
                          <div className="ba-row-note">{e.note || label}</div>
                          <div className="ba-row-sub">
                            {label} · {e.date.toLocaleDateString("en-US",
                              { month: "short", day: "numeric" })}
                          </div>
                        </div>
                        <div className="ba-row-amt">{money(e.amount)}</div>
                        <button className="ba-del" aria-label="Delete expense"
                          onClick={() => removeExpense(e.id)}>×</button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </>
        )}

        {tab === "plan" && (
          <>
            <section className="ba-section">
              <div className="ba-eyebrow">Monthly income</div>
              <div className="ba-income-card">
                <span className="ba-currency">$</span>
                <input className="ba-income-big" inputMode="decimal" placeholder="0.00"
                  value={incomeStr}
                  onChange={(e) => okNum(e.target.value) && setIncomeStr(e.target.value)} />
              </div>
            </section>

            <section className="ba-section ba-plan-intro">
              <div className="ba-eyebrow">Your situation</div>
              {(household === null || changingSituation) ? (
                <>
                  <p className="ba-plan-help">
                    Pick the option closest to you. It sets sensible starting
                    goals you can rename, add to, and adjust afterward.
                  </p>
                  <div className="ba-situations">
                    {HOUSEHOLDS.map((h, i) => (
                      <button key={i}
                        className={`ba-situation ${household === i ? "is-active" : ""}`}
                        onClick={() => changeHousehold(i)}>
                        <span>{h}</span>
                        {household === i && <span className="ba-situation-check">✓</span>}
                      </button>
                    ))}
                  </div>
                  {household !== null && (
                    <button className="ba-picker-cancel"
                      onClick={() => setChangingSituation(false)}>Cancel</button>
                  )}
                </>
              ) : (
                <div className="ba-situation-summary">
                  <span className="ba-situation-label">{HOUSEHOLDS[household]}</span>
                  <button className="ba-reset"
                    onClick={() => setChangingSituation(true)}>Change</button>
                </div>
              )}
            </section>

            {household === null ? (
              <div className="ba-notice-soft">
                Choose your situation above to build your starting plan. You can
                rename, add, and adjust every category afterward.
              </div>
            ) : (
              <>
                {income <= 0 && (
                  <div className="ba-notice">
                    Set your monthly income above to see dollar goals.
                  </div>
                )}

            <section className="ba-alloc">
              <div className="ba-alloc-top">
                <span>Planned {fmtPct(allocatedPct)}% of 100%</span>
                <span>{money(allocatedAmt)}</span>
              </div>
              <div className="ba-bar">
                <div className="ba-bar-fill" style={{
                  width: `${Math.min(allocatedPct, 100)}%`,
                  background: allocState === "over" ? "var(--over)"
                    : allocState === "done" ? "var(--good)" : "var(--warn)",
                }} />
              </div>
              <div className="ba-alloc-foot" style={{
                color: allocState === "over" ? "var(--over)"
                  : allocState === "done" ? "var(--good)" : "var(--warn)",
              }}>
                {allocState === "over"
                  ? `Over by ${fmtPct(allocatedPct - 100)}% (${money(allocatedAmt - income)})`
                  : allocState === "done"
                  ? "Every dollar assigned"
                  : `${fmtPct(toAssignPct)}% (${money(income - allocatedAmt)}) left to assign`}
              </div>
              {allocState === "under" && income > 0 && savingsCat && (
                <button className="ba-assign" onClick={assignRemainderToSavings}>
                  Add remaining to savings
                </button>
              )}
            </section>

            <section className="ba-section">
              <div className="ba-goal-head">
                <div className="ba-eyebrow">Category goals</div>
                <button className="ba-reset" onClick={resetCategories}>Reset to suggested</button>
              </div>
              <div className="ba-goals">
                {cats.map((c) => (
                  <div key={c.id} className="ba-goal-row">
                    <div className="ba-goal-line1">
                      <span className="ba-swatch" style={{ background: c.color }} />
                      <input className="ba-name-input" placeholder="Category name"
                        value={c.name}
                        onChange={(e) => setCatName(c.id, e.target.value)} />
                      <button className="ba-cat-del" aria-label="Delete category"
                        onClick={() => deleteCategory(c.id)}>×</button>
                    </div>
                    <div className="ba-goal-line2">
                      <span className="ba-goal-sugg">
                        {showSugg(c)
                          ? `sugg. ${c.range[0]}–${c.range[1]}%`
                          : "custom"}
                      </span>
                      <div className="ba-goal-inputs">
                        <div className="ba-goal-field">
                          <input className="ba-goal-input" inputMode="decimal"
                            value={bufVal(c.id, "pct", fmtPct(c.pct))}
                            onFocus={() => setBuf({ id: c.id, field: "pct", val: fmtPct(c.pct) })}
                            onChange={(e) => { if (okNum(e.target.value)) {
                              setBuf({ id: c.id, field: "pct", val: e.target.value });
                              setCatPct(c.id, e.target.value); } }}
                            onBlur={() => setBuf(null)} />
                          <span className="ba-unit">%</span>
                        </div>
                        <div className="ba-goal-field ba-goal-field-amt">
                          <span className="ba-unit ba-unit-pre">$</span>
                          <input className="ba-goal-input ba-goal-input-amt" inputMode="decimal"
                            disabled={income <= 0}
                            value={income > 0
                              ? bufVal(c.id, "amt", ((c.pct * income) / 100).toFixed(2))
                              : ""}
                            onFocus={() => setBuf({ id: c.id, field: "amt",
                              val: ((c.pct * income) / 100).toFixed(2) })}
                            onChange={(e) => { if (okNum(e.target.value)) {
                              setBuf({ id: c.id, field: "amt", val: e.target.value });
                              setCatAmt(c.id, e.target.value); } }}
                            onBlur={() => setBuf(null)} />
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <button className="ba-add-cat" onClick={addCategory}>+ Add category</button>
            </section>

            <section className="ba-section">
              <div className="ba-eyebrow">Emergency fund</div>
              <div className="ba-seg">
                <button className={stability === "stable" ? "is-active" : ""}
                  onClick={() => setStability("stable")}>Stable income</button>
                <button className={stability === "variable" ? "is-active" : ""}
                  onClick={() => setStability("variable")}>Variable income</button>
              </div>
              <p className="ba-plan-help">
                {stability === "variable"
                  ? "Variable or unpredictable income — aim for 6 months of expenses."
                  : "Steady paycheck — aim for 3 months of expenses."}
              </p>
              {income > 0 ? (
                <div className="ef-plan-box">
                  <div className="ef-plan-row">
                    <span>Target</span>
                    <span className="ef-plan-amt">{money(efTarget)}</span>
                  </div>
                  <div className="ef-plan-basis">
                    {efMonths} months × {money(monthlyExpenses)}/mo expenses
                  </div>
                  <div className="ba-bar" style={{ margin: "14px 0 8px" }}>
                    <div className="ba-bar-fill" style={{
                      width: `${efPct * 100}%`, background: "var(--savings)",
                    }} />
                  </div>
                  <div className="ef-foot">
                    {efFunded
                      ? "Fully funded — nice work."
                      : `${money(efSaved)} saved · covers ${monthsCovered.toFixed(1)} of ${efMonths} months`}
                  </div>
                  <div className="ef-saved-edit">
                    <span className="ef-saved-label">Already saved</span>
                    <div className="ba-goal-field ba-goal-field-amt">
                      <span className="ba-unit ba-unit-pre">$</span>
                      <input className="ba-goal-input ba-goal-input-amt" inputMode="decimal"
                        placeholder="0.00" value={efStart}
                        onChange={(e) => okNum(e.target.value) && setEfStart(e.target.value)} />
                    </div>
                  </div>
                </div>
              ) : (
                <div className="ba-notice">Set income to calculate your target.</div>
              )}
              <p className="ba-source">
                Guideline ranges: Bureau of Labor Statistics, American
                Demographics, Money, The Wall Street Journal.
              </p>
            </section>
              </>
            )}
          </>
        )}

        <footer className="ba-footer">Your data is saved on this device</footer>
      </div>
    </div>
  );
}

const css = `
@import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&family=Inter:wght@400;500;600&display=swap');

.ba-root {
  --bg: #F1F2EF; --card: #FFFFFF; --ink: #14171A; --muted: #6B7280;
  --line: #E4E6E2; --good: #12805C; --warn: #C98A2E; --over: #C0392B;
  --savings: #2E8B6F;
  --display: 'Space Grotesk', ui-sans-serif, system-ui, sans-serif;
  --body: 'Inter', ui-sans-serif, system-ui, sans-serif;
  background: var(--bg); min-height: 100%; font-family: var(--body);
  color: var(--ink); -webkit-font-smoothing: antialiased; padding: 20px 0 40px;
}
.ba-col { max-width: 430px; margin: 0 auto; padding: 0 18px; display: flex; flex-direction: column; gap: 16px; }
.ba-header { display: flex; align-items: flex-start; justify-content: space-between; padding-top: 4px; }
.ba-eyebrow { font-size: 11px; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); }
.ba-title { font-family: var(--display); font-size: 22px; font-weight: 600; margin: 2px 0 0; letter-spacing: -0.01em; }
.ba-count { font-size: 12px; color: var(--muted); padding-top: 16px; }

.ba-tabs { display: flex; gap: 4px; background: #E7E9E5; border-radius: 12px; padding: 4px; }
.ba-tabs button {
  flex: 1; border: none; background: none; font-family: var(--body); font-size: 14px;
  font-weight: 600; color: var(--muted); padding: 9px; border-radius: 9px; cursor: pointer;
  transition: background 0.15s, color 0.15s;
}
.ba-tabs button.is-active { background: var(--card); color: var(--ink); }

.ba-hero { background: var(--card); border: 1px solid var(--line); border-radius: 18px; padding: 22px 20px 20px; }
.ba-hero-label { font-size: 12px; font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase; color: var(--muted); }
.ba-hero.is-over .ba-hero-label { color: var(--over); }
.ba-hero-figure {
  font-family: var(--display); font-size: 42px; font-weight: 700; line-height: 1.05;
  letter-spacing: -0.02em; margin-top: 4px; font-variant-numeric: tabular-nums; color: var(--good);
}
.ba-hero.is-over .ba-hero-figure { color: var(--over); }
.ba-hero-cta { font-family: var(--display); font-size: 20px; font-weight: 600; color: var(--good); background: none; border: none; padding: 8px 0 2px; cursor: pointer; text-align: left; }
.ba-bar { height: 8px; background: #EDEFEB; border-radius: 99px; overflow: hidden; margin: 16px 0 10px; }
.ba-bar-fill { height: 100%; border-radius: 99px; transition: width 0.35s ease; }
.ba-hero-stats { font-size: 13px; color: var(--muted); font-variant-numeric: tabular-nums; display: flex; align-items: center; flex-wrap: wrap; gap: 2px; }
.ba-dot { margin: 0 6px; }
.ba-over-chip { margin-left: 8px; color: var(--over); font-weight: 600; font-size: 12px; background: #F8E9E7; padding: 2px 8px; border-radius: 99px; }

.ba-income-card { display: flex; align-items: center; gap: 8px; background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 14px 16px; }
.ba-income-big { flex: 1; border: none; outline: none; background: none; font-family: var(--display); font-size: 30px; font-weight: 700; color: var(--ink); letter-spacing: -0.01em; }

.ba-section { display: flex; flex-direction: column; gap: 12px; }

.ba-cats { display: flex; flex-direction: column; gap: 14px; }
.ba-cat-top { display: flex; justify-content: space-between; align-items: baseline; margin-bottom: 6px; gap: 10px; }
.ba-cat-name { display: flex; align-items: center; gap: 8px; font-size: 14px; font-weight: 500; min-width: 0; }
.ba-cat-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ba-cat-amt { font-family: var(--display); font-weight: 600; font-size: 14px; font-variant-numeric: tabular-nums; flex-shrink: 0; }
.ba-cat-goal { color: var(--muted); font-weight: 500; }
.ba-cat-bar { height: 7px; background: #EDEFEB; border-radius: 99px; overflow: hidden; }
.ba-cat-fill { height: 100%; border-radius: 99px; transition: width 0.35s ease; }
.ba-cat-note { font-size: 12px; margin-top: 5px; font-variant-numeric: tabular-nums; }
.ba-swatch { width: 10px; height: 10px; border-radius: 3px; display: inline-block; flex-shrink: 0; }

.ba-add { background: var(--card); border: 1px solid var(--line); border-radius: 18px; padding: 18px; }
.ba-amount-row { display: flex; align-items: center; gap: 6px; border-bottom: 2px solid var(--line); padding-bottom: 8px; }
.ba-currency { font-family: var(--display); font-size: 26px; font-weight: 600; color: var(--muted); }
.ba-amount-input { flex: 1; border: none; outline: none; font-family: var(--display); font-size: 30px; font-weight: 700; background: none; color: var(--ink); letter-spacing: -0.01em; }
.ba-chips { display: flex; flex-wrap: wrap; gap: 8px; }
.ba-chip { font-family: var(--body); font-size: 13px; font-weight: 500; padding: 7px 13px; border-radius: 99px; border: 1.5px solid var(--line); background: none; color: var(--muted); cursor: pointer; transition: border-color 0.15s, color 0.15s; }
.ba-chip.is-active { font-weight: 600; }
.ba-note-input { border: 1px solid var(--line); border-radius: 12px; padding: 11px 13px; font-family: var(--body); font-size: 14px; outline: none; color: var(--ink); }
.ba-note-input::placeholder { color: #9CA3AF; }
.ba-add-btn { font-family: var(--body); font-size: 15px; font-weight: 600; color: #fff; background: var(--ink); border: none; border-radius: 12px; padding: 13px; cursor: pointer; transition: opacity 0.15s; }
.ba-add-btn:disabled { opacity: 0.35; cursor: default; }

.ba-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; }
.ba-row { display: flex; align-items: center; gap: 11px; padding: 12px 2px; border-bottom: 1px solid var(--line); }
.ba-row:last-child { border-bottom: none; }
.ba-row-main { flex: 1; min-width: 0; }
.ba-row-note { font-size: 14px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.ba-row-sub { font-size: 12px; color: var(--muted); margin-top: 1px; }
.ba-row-amt { font-family: var(--display); font-weight: 600; font-size: 15px; font-variant-numeric: tabular-nums; }
.ba-del { border: none; background: none; color: #C4C7C2; font-size: 20px; line-height: 1; cursor: pointer; padding: 2px 4px; }
.ba-del:hover { color: var(--over); }
.ba-empty { font-size: 14px; color: var(--muted); background: var(--card); border: 1px dashed var(--line); border-radius: 14px; padding: 20px; text-align: center; line-height: 1.5; }

.ba-plan-intro { gap: 10px; }
.ba-select {
  font-family: var(--body); font-size: 15px; font-weight: 500; color: var(--ink);
  background: var(--card); border: 1px solid var(--line); border-radius: 12px;
  padding: 12px 14px; outline: none; -webkit-appearance: none; appearance: none;
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='8' viewBox='0 0 12 8'%3E%3Cpath d='M1 1l5 5 5-5' stroke='%236B7280' stroke-width='1.6' fill='none' stroke-linecap='round'/%3E%3C/svg%3E");
  background-repeat: no-repeat; background-position: right 14px center;
}
.ba-plan-help { font-size: 13px; color: var(--muted); line-height: 1.5; margin: 0; }
.ba-notice { font-size: 13px; color: var(--warn); background: #FBF4E6; border: 1px solid #F0E2C4; border-radius: 12px; padding: 12px 14px; line-height: 1.4; }
.ba-alloc { background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 16px 18px; }
.ba-alloc-top { display: flex; justify-content: space-between; font-size: 13px; font-weight: 600; font-variant-numeric: tabular-nums; }
.ba-alloc-top span:last-child { color: var(--muted); font-weight: 500; }
.ba-alloc-foot { font-size: 12px; font-variant-numeric: tabular-nums; }
.ba-assign { margin-top: 12px; width: 100%; font-family: var(--body); font-size: 13px; font-weight: 600; color: var(--savings); background: #E4F1EB; border: none; border-radius: 10px; padding: 10px; cursor: pointer; }

.ba-goal-head { display: flex; justify-content: space-between; align-items: center; }
.ba-reset { font-family: var(--body); font-size: 12px; font-weight: 600; color: var(--good); background: none; border: none; cursor: pointer; padding: 2px; }
.ba-goals { display: flex; flex-direction: column; }
.ba-goal-row { padding: 12px 0; border-bottom: 1px solid var(--line); }
.ba-goal-row:last-child { border-bottom: none; }
.ba-goal-line1 { display: flex; align-items: center; gap: 9px; }
.ba-name-input {
  flex: 1; min-width: 0; border: none; outline: none; background: none;
  font-family: var(--body); font-size: 15px; font-weight: 500; color: var(--ink);
  border-bottom: 1px solid transparent; padding: 2px 0;
}
.ba-name-input:focus { border-bottom-color: var(--line); }
.ba-name-input::placeholder { color: #9CA3AF; }
.ba-cat-del { border: none; background: none; color: #C4C7C2; font-size: 18px; line-height: 1; cursor: pointer; padding: 2px 4px; flex-shrink: 0; }
.ba-cat-del:hover { color: var(--over); }
.ba-goal-line2 { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-top: 8px; padding-left: 19px; }
.ba-goal-sugg { font-size: 11px; color: var(--muted); }
.ba-goal-inputs { display: flex; gap: 7px; flex-shrink: 0; }
.ba-goal-field { display: flex; align-items: center; background: #F5F6F3; border: 1px solid var(--line); border-radius: 9px; padding: 0 8px; }
.ba-goal-input { width: 38px; border: none; outline: none; background: none; font-family: var(--display); font-size: 14px; font-weight: 600; color: var(--ink); text-align: right; font-variant-numeric: tabular-nums; padding: 8px 0; }
.ba-goal-input-amt { width: 66px; }
.ba-goal-input:disabled { color: #B8BCB6; }
.ba-unit { font-size: 13px; color: var(--muted); font-weight: 500; }
.ba-unit-pre { margin-right: 1px; }
.ba-add-cat { margin-top: 4px; font-family: var(--body); font-size: 14px; font-weight: 600; color: var(--muted); background: none; border: 1.5px dashed var(--line); border-radius: 12px; padding: 12px; cursor: pointer; transition: color 0.15s, border-color 0.15s; }
.ba-add-cat:hover { color: var(--ink); border-color: #C4C7C2; }

.ba-seg { display: flex; gap: 4px; background: #E7E9E5; border-radius: 12px; padding: 4px; }
.ba-seg button { flex: 1; border: none; background: none; font-family: var(--body); font-size: 13px; font-weight: 600; color: var(--muted); padding: 9px; border-radius: 9px; cursor: pointer; transition: background 0.15s, color 0.15s; }
.ba-seg button.is-active { background: var(--card); color: var(--ink); }
.ef-plan-box { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 14px 16px; }
.ef-plan-row { display: flex; justify-content: space-between; align-items: baseline; }
.ef-plan-amt { font-family: var(--display); font-size: 22px; font-weight: 700; font-variant-numeric: tabular-nums; }
.ef-plan-basis { font-size: 12px; color: var(--muted); margin-top: 2px; font-variant-numeric: tabular-nums; }
.ef-foot { font-size: 12px; color: var(--muted); font-variant-numeric: tabular-nums; }
.ef-saved-edit { display: flex; justify-content: space-between; align-items: center; margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--line); }
.ef-saved-label { font-size: 14px; font-weight: 500; }

.ba-source { font-size: 11px; color: #A3A7A1; line-height: 1.5; margin: 4px 0 0; }
.ba-situations { display: flex; flex-direction: column; gap: 8px; }
.ba-situation { display: flex; justify-content: space-between; align-items: center; text-align: left; font-family: var(--body); font-size: 14px; font-weight: 500; color: var(--ink); background: var(--card); border: 1.5px solid var(--line); border-radius: 12px; padding: 14px 16px; cursor: pointer; transition: border-color 0.15s, color 0.15s; }
.ba-situation:hover { border-color: #C4C7C2; }
.ba-situation.is-active { border-color: var(--good); color: var(--good); font-weight: 600; }
.ba-situation-check { color: var(--good); font-weight: 700; }
.ba-situation-summary { display: flex; justify-content: space-between; align-items: center; background: var(--card); border: 1px solid var(--line); border-radius: 12px; padding: 12px 16px; }
.ba-situation-label { font-size: 15px; font-weight: 600; }
.ba-picker-cancel { align-self: flex-start; font-family: var(--body); font-size: 12px; font-weight: 600; color: var(--muted); background: none; border: none; cursor: pointer; padding: 4px 2px; }
.ba-notice-soft { font-size: 13px; color: var(--muted); background: var(--card); border: 1px dashed var(--line); border-radius: 12px; padding: 16px; line-height: 1.5; }
.ba-footer { text-align: center; font-size: 11px; color: #A3A7A1; margin-top: 6px; }
button:focus-visible, input:focus-visible, select:focus-visible { outline: 2px solid var(--good); outline-offset: 2px; }
@media (prefers-reduced-motion: reduce) { .ba-bar-fill, .ba-cat-fill { transition: none; } }
`;
