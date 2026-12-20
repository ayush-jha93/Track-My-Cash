"use client";

import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Plus, Sparkles, Trash2, PiggyBank } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalShell } from "@/components/modal-shell";
import { MoneyDisplay } from "@/components/money-display";
import type {
  AccountRecord,
  AppSettingsRecord,
  GoalJarRecord,
  TransactionRecord,
} from "@/lib/db";
import { calcRoundUpMinor, toMinorUnits } from "@/lib/money";
import { isInMonth } from "@/lib/dates";
import {
  contributeToJar,
  deleteGoalJar,
  upsertGoalJar,
} from "@/hooks/use-finance-data";
import { goalJarFormSchema } from "@/lib/schemas";

const JAR_COLORS = ["#14533c", "#c2410c", "#2b6cb0", "#6b5b95", "#b45309", "#0f766e"];

interface MoneyJarsViewProps {
  monthKey: string;
  accounts: AccountRecord[];
  goals: GoalJarRecord[];
  transactions: TransactionRecord[];
  settings: AppSettingsRecord;
}

export function MoneyJarsView({
  monthKey,
  accounts,
  goals,
  transactions,
  settings,
}: MoneyJarsViewProps) {
  const currency = settings.currency;
  const savingsDefault =
    accounts.find((a) => a.type === "savings")?.id ?? "";
  const sourceDefault =
    accounts.find((a) => a.type === "bank")?.id ?? accounts[0]?.id ?? "";

  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState("");
  const [target, setTarget] = useState("");
  const [saved, setSaved] = useState("0");
  const [color, setColor] = useState(JAR_COLORS[0]);
  const [deadline, setDeadline] = useState("");
  const [linkedAccountId, setLinkedAccountId] = useState(savingsDefault);
  const [error, setError] = useState("");

  const totalSavedMinor = useMemo(
    () => goals.reduce((s, g) => s + g.savedMinor, 0),
    [goals]
  );
  const totalTargetMinor = useMemo(
    () => goals.reduce((s, g) => s + g.targetMinor, 0),
    [goals]
  );

  const monthRoundUpMinor = useMemo(() => {
    return transactions
      .filter((t) => t.type === "expense" && isInMonth(t.date, monthKey))
      .reduce((s, t) => s + calcRoundUpMinor(t.amountMinor, settings.roundUpStepMinor), 0);
  }, [transactions, monthKey, settings.roundUpStepMinor]);

  async function handleCreateJar(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const parsed = goalJarFormSchema.safeParse({ name, target, saved, color, deadline });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Invalid jar details");
      return;
    }
    await upsertGoalJar({
      name: parsed.data.name,
      targetMinor: toMinorUnits(parsed.data.target),
      savedMinor: toMinorUnits(parsed.data.saved),
      color: parsed.data.color,
      deadline: parsed.data.deadline || undefined,
      linkedAccountId: linkedAccountId || undefined,
    });
    setName("");
    setTarget("");
    setSaved("0");
    setDeadline("");
    setModalOpen(false);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-widest text-muted-foreground">
            Savings Envelopes
          </p>
          <h1 className="font-serif text-3xl font-normal tracking-tight text-foreground">
            Money Jars
          </h1>
        </div>
        <Button onClick={() => setModalOpen(true)} className="h-10 gap-1.5 w-fit">
          <Plus className="size-4" /> New Jar
        </Button>
      </div>

      {/* Summary & Round-Up Banner */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
        <div className="surface-card p-5 md:col-span-7 flex flex-col justify-between">
          <span className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Total Saved Across Jars
          </span>
          <div className="mt-2 flex items-baseline gap-2">
            <MoneyDisplay
              minor={totalSavedMinor}
              currency={currency}
              hideDecimalsIfWhole
              className="font-serif text-3xl sm:text-4xl text-foreground"
            />
            {totalTargetMinor > 0 && (
              <span className="text-sm text-muted-foreground">
                of <MoneyDisplay minor={totalTargetMinor} currency={currency} hideDecimalsIfWhole />
              </span>
            )}
          </div>
        </div>

        <div className="surface-card p-5 md:col-span-5 flex flex-col justify-between bg-primary/[0.03] border-primary/20">
          <div className="flex items-center gap-1.5 text-xs font-medium text-primary">
            <Sparkles className="size-3.5" />
            <span>
              {settings.roundUpEnabled
                ? "Virtual Round-Ups This Month"
                : "Round-Ups Paused (Enable in Settings)"}
            </span>
          </div>
          <div className="mt-2 flex items-end justify-between gap-2">
            <MoneyDisplay
              minor={settings.roundUpEnabled ? monthRoundUpMinor : 0}
              currency={currency}
              hideDecimalsIfWhole
              className="font-serif text-2xl sm:text-3xl text-foreground"
            />
            {settings.roundUpEnabled && goals[0] && monthRoundUpMinor > 0 && (
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  void contributeToJar(goals[0].id, monthRoundUpMinor, sourceDefault)
                }
                className="text-xs"
              >
                Sweep to {goals[0].name}
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Jars Grid */}
      {goals.length === 0 ? (
        <div className="surface-card p-10 text-center">
          <PiggyBank className="mx-auto size-10 text-muted-foreground/60 mb-3" />
          <h2 className="font-serif text-xl text-foreground">Create your first Money Jar</h2>
          <p className="mt-1 text-sm text-muted-foreground max-w-sm mx-auto">
            Set aside funds for an emergency buffer, a trip, or a new laptop and watch your jar fill up.
          </p>
          <Button onClick={() => setModalOpen(true)} className="mt-5 gap-1.5">
            <Plus className="size-4" /> Create Jar
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {goals.map((jar) => {
            const pct =
              jar.targetMinor > 0
                ? Math.min(100, Math.round((jar.savedMinor / jar.targetMinor) * 100))
                : 0;
            const remaining = Math.max(0, jar.targetMinor - jar.savedMinor);

            return (
              <div
                key={jar.id}
                className="surface-card p-5 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-serif text-lg font-medium text-foreground">{jar.name}</h3>
                    {jar.deadline && (
                      <p className="text-xs text-muted-foreground">Target by {jar.deadline}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => void deleteGoalJar(jar.id)}
                    aria-label={`Delete ${jar.name}`}
                    className="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>

                {/* Animated Tactile Jar Visual */}
                <div className="relative mx-auto h-36 w-28 overflow-hidden rounded-b-3xl rounded-t-xl border-2 border-border bg-muted/40">
                  <div className="absolute inset-x-4 top-0 h-2 rounded-b-md bg-border/80" />
                  <motion.div
                    initial={{ height: 0 }}
                    animate={{ height: `${pct}%` }}
                    transition={{ type: "spring", stiffness: 120, damping: 20 }}
                    className="absolute inset-x-0 bottom-0"
                    style={{
                      backgroundColor: jar.color,
                      opacity: 0.85,
                    }}
                  />
                  <div className="relative z-10 flex h-full flex-col items-center justify-center">
                    <span className="money rounded-full bg-card/90 px-2.5 py-0.5 text-sm font-semibold text-foreground shadow-xs">
                      {pct}%
                    </span>
                  </div>
                </div>

                <div>
                  <div className="flex items-baseline justify-between text-sm">
                    <MoneyDisplay
                      minor={jar.savedMinor}
                      currency={currency}
                      hideDecimalsIfWhole
                      className="font-semibold text-foreground"
                    />
                    <span className="text-xs text-muted-foreground">
                      / <MoneyDisplay minor={jar.targetMinor} currency={currency} hideDecimalsIfWhole />
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {remaining === 0 ? (
                      <span className="font-medium text-income">Goal reached!</span>
                    ) : (
                      <>
                        <MoneyDisplay minor={remaining} currency={currency} hideDecimalsIfWhole /> to go
                      </>
                    )}
                  </p>

                  {/* Quick Fill Actions (transfers from primary bank to linked savings account) */}
                  <div className="mt-3.5 grid grid-cols-3 gap-1.5">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        void contributeToJar(jar.id, toMinorUnits(500), sourceDefault)
                      }
                      className="money text-xs h-8"
                    >
                      +500
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        void contributeToJar(jar.id, toMinorUnits(2000), sourceDefault)
                      }
                      className="money text-xs h-8"
                    >
                      +2k
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        void contributeToJar(jar.id, toMinorUnits(5000), sourceDefault)
                      }
                      className="money text-xs h-8"
                    >
                      +5k
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* New Jar Modal */}
      <ModalShell
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Create a Money Jar"
        subtitle="Give your savings a clear destination."
        size="sm"
      >
        <form onSubmit={handleCreateJar} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="jar-name">Jar Name</Label>
            <Input
              id="jar-name"
              placeholder="Emergency Fund, Goa Trip, Bike..."
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="jar-target">Target ({currency})</Label>
              <Input
                id="jar-target"
                type="number"
                min="1"
                placeholder="50000"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                className="money"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="jar-saved">Starting Amount</Label>
              <Input
                id="jar-saved"
                type="number"
                min="0"
                value={saved}
                onChange={(e) => setSaved(e.target.value)}
                className="money"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="jar-linked-acc">Linked Savings Account (real transfers)</Label>
            <select
              id="jar-linked-acc"
              value={linkedAccountId}
              onChange={(e) => setLinkedAccountId(e.target.value)}
              className="flex h-9 w-full rounded-lg border border-input bg-card px-2.5 text-sm outline-none"
            >
              <option value="">Virtual envelope only</option>
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name} ({a.type})
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="jar-deadline">Target Date (optional)</Label>
            <Input
              id="jar-deadline"
              type="date"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Jar Color</Label>
            <div className="flex gap-2">
              {JAR_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setColor(c)}
                  className={`size-7 rounded-full transition-transform ${
                    color === c ? "ring-2 ring-offset-2 ring-foreground scale-110" : ""
                  }`}
                  style={{ backgroundColor: c }}
                  aria-label={`Select color ${c}`}
                />
              ))}
            </div>
          </div>
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Create Jar</Button>
          </div>
        </form>
      </ModalShell>
    </div>
  );
}
