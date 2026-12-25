import { useEffect, useMemo, useState } from "react";
import {
  Check,
  Cloud,
  LogIn,
  Plus,
  RotateCcw,
  Save,
  Search,
  X,
} from "lucide-react";
import { RN_CITY_OPTIONS } from "../shared/rnCities";
import {
  DEFAULT_EDITORIAL_RULES,
  areRulesEqual,
  normalizeCityKey,
  sanitizeEditorialRules,
  type EditorialRulesConfig,
} from "../shared/types";

interface EditorialRulesViewProps {
  rules: EditorialRulesConfig;
  isSaving: boolean;
  userEmail: string | null;
  onSaveRules: (next: EditorialRulesConfig) => void;
  onRestoreDefaults: () => void;
  onSignInGoogle: () => void;
}

const WMO_CANDIDATES: Array<{ code: number; label: string }> = [
  { code: 0, label: "0 · Céu limpo" },
  { code: 1, label: "1 · Poucas nuvens" },
  { code: 2, label: "2 · Parcialmente nublado" },
  { code: 3, label: "3 · Nublado" },
];

export function EditorialRulesView({
  rules,
  isSaving,
  userEmail,
  onSaveRules,
  onRestoreDefaults,
  onSignInGoogle,
}: EditorialRulesViewProps) {
  const [draft, setDraft] = useState<EditorialRulesConfig>(rules);
  const [newSolarPhrase, setNewSolarPhrase] = useState("");
  const [newRainKeyword, setNewRainKeyword] = useState("");
  const [newCloudyKeyword, setNewCloudyKeyword] = useState("");
  const [query, setQuery] = useState("");

  useEffect(() => {
    setDraft(rules);
  }, [rules]);

  const isDefault = useMemo(
    () => areRulesEqual(draft, DEFAULT_EDITORIAL_RULES),
    [draft]
  );
  const hasUnsavedChanges = useMemo(() => !areRulesEqual(draft, rules), [draft, rules]);

  const filteredCities = useMemo(() => {
    const q = normalizeCityKey(query.trim());
    if (!q) return RN_CITY_OPTIONS;
    return RN_CITY_OPTIONS.filter(
      (c) =>
        normalizeCityKey(c.label).includes(q) ||
        c.key.includes(q) ||
        String(c.climatempoId).includes(q)
    );
  }, [query]);

  const addListItem = (
    field: "solarPhrases" | "rainKeywords" | "cloudyKeywords",
    rawValue: string,
    clearFn: (v: string) => void
  ) => {
    const clean = rawValue.trim().toLowerCase().slice(0, 60);
    if (!clean) return;
    if (draft[field].includes(clean) || draft[field].length >= 20) {
      clearFn("");
      return;
    }
    setDraft((prev) => ({
      ...prev,
      [field]: [...prev[field], clean],
    }));
    clearFn("");
  };

  const removeListItem = (
    field: "solarPhrases" | "rainKeywords" | "cloudyKeywords",
    value: string
  ) => {
    if (draft[field].length <= 1) return;
    setDraft((prev) => ({
      ...prev,
      [field]: prev[field].filter((item) => item !== value),
    }));
  };

  const toggleSolarWmo = (code: number) => {
    setDraft((prev) => {
      const exists = prev.solarWmoCodes.includes(code);
      if (exists && prev.solarWmoCodes.length <= 1) return prev;
      const next = exists
        ? prev.solarWmoCodes.filter((c) => c !== code)
        : [...prev.solarWmoCodes, code].sort((a, b) => a - b);
      return { ...prev, solarWmoCodes: next };
    });
  };

  const handleSave = () => {
    const clean = sanitizeEditorialRules(draft);
    setDraft(clean);
    onSaveRules(clean);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-5 border-b border-hairline">
        <div>
          <div className="flex flex-wrap items-center gap-x-2 text-xs text-ink-muted">
            <span>Manual da Redação · Regras Editáveis</span>
            <span aria-hidden="true">·</span>
            <span className={isDefault ? "text-ink-muted" : "text-solar font-medium"}>
              {isDefault ? "Regra base do LEIA-ME ativa" : "Regras personalizadas"}
            </span>
            <span aria-hidden="true">·</span>
            <span>{userEmail ? "Sincronizado na nuvem" : "Salvo localmente"}</span>
          </div>
          <h1 className="font-editorial text-3xl font-semibold text-ink tracking-tight mt-1">
            Regras Editoriais & Cache RN
          </h1>
          <p className="text-sm text-ink-muted mt-1.5 max-w-2xl leading-relaxed">
            Personalize os critérios de classificação entre Ensolarado e Nublado, limites térmicos e
            uso do fallback Open-Meteo. As alterações passam a valer imediatamente nas próximas
            consultas ao Climatempo.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {!userEmail && (
            <button
              type="button"
              onClick={onSignInGoogle}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-ink bg-surface hover:bg-surface-muted border border-hairline-strong rounded-md transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogIn className="w-3.5 h-3.5" />
              Sincronizar com Google
            </button>
          )}
          <button
            type="button"
            onClick={onRestoreDefaults}
            disabled={isSaving || (isDefault && !hasUnsavedChanges)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-ink bg-surface hover:bg-surface-muted border border-hairline-strong rounded-md transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Restaurar Padrões
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving || !hasUnsavedChanges}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-ink hover:bg-ink/90 rounded-md transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap"
          >
            {isSaving ? (
              <>Salvando...</>
            ) : !hasUnsavedChanges ? (
              <>
                <Check className="w-3.5 h-3.5" />
                Salvo
              </>
            ) : (
              <>
                <Save className="w-3.5 h-3.5" />
                Salvar Regras
              </>
            )}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Editable Rules Form */}
        <section className="lg:col-span-7 bg-surface border border-hairline rounded-lg p-6 space-y-6">
          {/* Fallback & Temperature Bounds */}
          <div className="space-y-4">
            <h2 className="font-editorial text-xl font-semibold text-ink">
              1. Fontes e coerência térmica
            </h2>

            <div className="flex items-start justify-between gap-4 py-3 border-y border-hairline">
              <div>
                <div className="text-sm font-medium text-ink">
                  Permitir fallback automático na Open-Meteo
                </div>
                <p className="text-xs text-ink-muted mt-0.5 leading-relaxed">
                  Quando ativado, cidades sem resposta válida no Climatempo usam a Open-Meteo com o
                  marcador <code className="font-mono text-solar font-semibold">*</code>. Desative
                  para exigir exclusivamente o Climatempo.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={draft.allowOpenMeteoFallback}
                onClick={() =>
                  setDraft((prev) => ({
                    ...prev,
                    allowOpenMeteoFallback: !prev.allowOpenMeteoFallback,
                  }))
                }
                className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  draft.allowOpenMeteoFallback
                    ? "bg-ink text-white border-ink"
                    : "bg-paper text-ink-muted border-hairline-strong hover:text-ink"
                }`}
              >
                {draft.allowOpenMeteoFallback ? "Ativado" : "Desativado"}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <label className="block">
                <span className="block text-xs font-medium text-ink mb-1">
                  Temperatura mínima válida (°C)
                </span>
                <input
                  type="number"
                  min={-20}
                  max={30}
                  value={draft.minValidTemp}
                  onChange={(e) => {
                    const n = Number.parseInt(e.target.value, 10);
                    if (Number.isFinite(n)) {
                      setDraft((prev) => ({ ...prev, minValidTemp: n }));
                    }
                  }}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-paper border border-hairline-strong rounded-md text-ink focus:outline-none focus:border-ink"
                />
                <span className="block text-[11px] text-ink-muted mt-1">
                  Padrão base: -10°C (faixa permitida: -20 a 30)
                </span>
              </label>

              <label className="block">
                <span className="block text-xs font-medium text-ink mb-1">
                  Temperatura máxima válida (°C)
                </span>
                <input
                  type="number"
                  min={30}
                  max={65}
                  value={draft.maxValidTemp}
                  onChange={(e) => {
                    const n = Number.parseInt(e.target.value, 10);
                    if (Number.isFinite(n)) {
                      setDraft((prev) => ({ ...prev, maxValidTemp: n }));
                    }
                  }}
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-paper border border-hairline-strong rounded-md text-ink focus:outline-none focus:border-ink"
                />
                <span className="block text-[11px] text-ink-muted mt-1">
                  Padrão base: 55°C (faixa permitida: 30 a 65)
                </span>
              </label>
            </div>
          </div>

          {/* Panorama Classification Rules */}
          <div className="pt-5 border-t border-hairline space-y-5">
            <div>
              <h2 className="font-editorial text-xl font-semibold text-ink">
                2. Classificação de panoramas (Ensolarado / Nublado)
              </h2>
              <p className="text-xs text-ink-muted mt-1">
                O padrão gráfico utiliza apenas Ensolarado e Nublado. Ajuste abaixo quais termos do
                Climatempo e códigos WMO da Open-Meteo correspondem a cada ícone.
              </p>
            </div>

            {/* Solar Phrases */}
            <div className="space-y-2">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-semibold text-solar">
                  Frases exatas para Ensolarado (Manhã + Tarde no Climatempo)
                </span>
                <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                  {draft.solarPhrases.length}/20
                </span>
              </div>
              <div className="divide-y divide-hairline border border-hairline rounded-md bg-paper/50">
                {draft.solarPhrases.map((phrase) => (
                  <div
                    key={phrase}
                    className="px-3 py-1.5 flex items-center justify-between gap-2 text-xs"
                  >
                    <span className="font-mono text-ink">{phrase}</span>
                    <button
                      type="button"
                      onClick={() => removeListItem("solarPhrases", phrase)}
                      disabled={draft.solarPhrases.length <= 1}
                      aria-label={`Remover ${phrase}`}
                      className="text-ink-muted hover:text-broadcast disabled:opacity-30 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newSolarPhrase}
                  onChange={(e) => setNewSolarPhrase(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addListItem("solarPhrases", newSolarPhrase, setNewSolarPhrase);
                    }
                  }}
                  placeholder="Ex.: sol com muitas nuvens"
                  className="flex-1 px-3 py-1.5 text-xs bg-paper border border-hairline-strong rounded-md text-ink focus:outline-none focus:border-ink"
                />
                <button
                  type="button"
                  onClick={() =>
                    addListItem("solarPhrases", newSolarPhrase, setNewSolarPhrase)
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-ink bg-paper hover:bg-surface-muted border border-hairline-strong rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Adicionar
                </button>
              </div>
            </div>

            {/* Rain Keywords */}
            <div className="space-y-2">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-semibold text-cloudy">
                  Radicais de chuva → Nublado (têm prioridade sobre Sol)
                </span>
                <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                  {draft.rainKeywords.length}/20
                </span>
              </div>
              <div className="flex flex-wrap gap-2 p-2.5 border border-hairline rounded-md bg-paper/50">
                {draft.rainKeywords.map((kw) => (
                  <span
                    key={kw}
                    className="inline-flex items-center gap-1.5 px-2 py-1 bg-surface border border-hairline rounded-xs font-mono text-xs text-ink"
                  >
                    {kw}
                    <button
                      type="button"
                      onClick={() => removeListItem("rainKeywords", kw)}
                      disabled={draft.rainKeywords.length <= 1}
                      aria-label={`Remover ${kw}`}
                      className="text-ink-muted hover:text-broadcast disabled:opacity-30 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newRainKeyword}
                  onChange={(e) => setNewRainKeyword(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addListItem("rainKeywords", newRainKeyword, setNewRainKeyword);
                    }
                  }}
                  placeholder="Ex.: chuvisco"
                  className="flex-1 px-3 py-1.5 text-xs bg-paper border border-hairline-strong rounded-md text-ink focus:outline-none focus:border-ink"
                />
                <button
                  type="button"
                  onClick={() =>
                    addListItem("rainKeywords", newRainKeyword, setNewRainKeyword)
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-ink bg-paper hover:bg-surface-muted border border-hairline-strong rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Adicionar
                </button>
              </div>
            </div>

            {/* Cloudy Keywords */}
            <div className="space-y-2">
              <div className="flex items-baseline justify-between">
                <span className="text-xs font-semibold text-cloudy">
                  Radicais de nuvens / nevoeiro → Nublado
                </span>
                <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                  {draft.cloudyKeywords.length}/20
                </span>
              </div>
              <div className="flex flex-wrap gap-2 p-2.5 border border-hairline rounded-md bg-paper/50">
                {draft.cloudyKeywords.map((kw) => (
                  <span
                    key={kw}
                    className="inline-flex items-center gap-1.5 px-2 py-1 bg-surface border border-hairline rounded-xs font-mono text-xs text-ink"
                  >
                    {kw}
                    <button
                      type="button"
                      onClick={() => removeListItem("cloudyKeywords", kw)}
                      disabled={draft.cloudyKeywords.length <= 1}
                      aria-label={`Remover ${kw}`}
                      className="text-ink-muted hover:text-broadcast disabled:opacity-30 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCloudyKeyword}
                  onChange={(e) => setNewCloudyKeyword(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addListItem("cloudyKeywords", newCloudyKeyword, setNewCloudyKeyword);
                    }
                  }}
                  placeholder="Ex.: encoberto"
                  className="flex-1 px-3 py-1.5 text-xs bg-paper border border-hairline-strong rounded-md text-ink focus:outline-none focus:border-ink"
                />
                <button
                  type="button"
                  onClick={() =>
                    addListItem("cloudyKeywords", newCloudyKeyword, setNewCloudyKeyword)
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-ink bg-paper hover:bg-surface-muted border border-hairline-strong rounded-md cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Adicionar
                </button>
              </div>
            </div>

            {/* WMO Solar Codes */}
            <div className="space-y-2">
              <span className="block text-xs font-semibold text-ink">
                Códigos WMO da Open-Meteo considerados Ensolarado (demais viram Nublado)
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {WMO_CANDIDATES.map((item) => {
                  const active = draft.solarWmoCodes.includes(item.code);
                  return (
                    <button
                      key={item.code}
                      type="button"
                      onClick={() => toggleSolarWmo(item.code)}
                      className={`px-2.5 py-2 text-xs font-medium rounded-md border text-left transition-colors cursor-pointer ${
                        active
                          ? "bg-ink text-white border-ink"
                          : "bg-paper text-ink-muted border-hairline-strong hover:text-ink"
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Newsroom editorial note */}
          <div className="pt-5 border-t border-hairline space-y-2">
            <label htmlFor="editorial-note" className="block font-editorial text-xl font-semibold text-ink">
              3. Diretriz da redação
            </label>
            <textarea
              id="editorial-note"
              rows={3}
              maxLength={500}
              value={draft.journalEditorialNote}
              onChange={(e) =>
                setDraft((prev) => ({
                  ...prev,
                  journalEditorialNote: e.target.value,
                }))
              }
              className="w-full p-3 text-sm bg-paper border border-hairline-strong rounded-md text-ink focus:outline-none focus:border-ink resize-y"
            />
            <div className="flex items-center justify-between text-[11px] text-ink-muted">
              <span>Exibida como lembrete de conferência na barra editorial.</span>
              <span className="font-mono tabular-nums">
                {draft.journalEditorialNote.length}/500
              </span>
            </div>
          </div>
        </section>

        {/* Right: Searchable 169 RN cities cache */}
        <section className="lg:col-span-5 bg-surface border border-hairline rounded-lg overflow-hidden">
          <div className="p-4 border-b border-hairline space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h2 className="font-editorial text-xl font-semibold text-ink">
                Cache Climatempo RN
              </h2>
              <span className="font-mono text-xs text-ink-muted tabular-nums">
                {filteredCities.length} de {RN_CITY_OPTIONS.length}
              </span>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Filtrar município ou ID Climatempo..."
                className="w-full pl-9 pr-3 py-2 text-sm bg-paper border border-hairline-strong rounded-md text-ink placeholder:text-ink-muted focus:outline-none focus:border-ink"
              />
            </div>

            <div className="flex items-center gap-2 text-xs text-ink-muted">
              <Cloud className="w-3.5 h-3.5 shrink-0" />
              <span>Equivalências ativas: Assú / Assu / Açú → ID 1365 (acu)</span>
            </div>
          </div>

          <div className="max-h-[580px] overflow-y-auto divide-y divide-hairline">
            {filteredCities.length === 0 ? (
              <div className="p-8 text-center text-sm text-ink-muted">
                Nenhum município encontrado para “{query}”.
              </div>
            ) : (
              filteredCities.map((city) => (
                <div
                  key={city.key}
                  className="px-4 py-2.5 flex items-center justify-between gap-4 text-sm hover:bg-paper/80 transition-colors"
                >
                  <div className="min-w-0">
                    <span className="font-medium text-ink">{city.label}</span>
                    <span className="ml-2 font-mono text-xs text-ink-muted">
                      /{city.key}-rn
                    </span>
                  </div>
                  <span className="font-mono text-xs font-medium text-ink-muted tabular-nums shrink-0">
                    ID {city.climatempoId}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
