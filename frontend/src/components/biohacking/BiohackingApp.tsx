import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpen, Bot, CalendarDays, Download, FileDown, FolderOutput, LayoutGrid, Network, PlusCircle, Search, Sparkles, Zap,
} from 'lucide-react';
import { bioApi } from '../../bioApi';
import { BioEntity, BioEntry } from '../../bioTypes';
import { Dashboard } from './Dashboard';
import { KnowledgeBaseView } from './KnowledgeBaseView';
import { EntitiesView } from './EntitiesView';
import { DiaryView } from './DiaryView';
import { GraphView } from './GraphView';
import { MindMapsView } from './MindMapsView';
import { FactCardsView } from './FactCardsView';
import { EntryModal } from './EntryModal';
import { IntakeModal } from './IntakeModal';
import { AssistantDrawer } from '../AssistantDrawer';

type BioTab = 'dashboard' | 'knowledge' | 'entities' | 'diary' | 'graph' | 'mindmaps' | 'cards';

const NAV: { id: BioTab; label: string; icon: any }[] = [
  { id: 'dashboard', label: 'Дашборд', icon: LayoutGrid },
  { id: 'knowledge', label: 'База знаний', icon: BookOpen },
  { id: 'entities', label: 'Темы и увлечения', icon: Sparkles },
  { id: 'diary', label: 'Дневник активности', icon: CalendarDays },
  { id: 'graph', label: 'Граф связей', icon: Network },
  { id: 'mindmaps', label: 'Майнд-карты', icon: Network },
  { id: 'cards', label: 'Факт-карты', icon: Zap },
];

export function BiohackingApp({ onExit, notify, onOpenReader, requestedEntryId, onEntryRequestConsumed }: {
  onExit: () => void;
  notify: (m: string) => void;
  onOpenReader: (bookId: string, paraIndex: number, highlightId?: string) => void;
  requestedEntryId?: { entryId: string; seq: number } | null;
  onEntryRequestConsumed: () => void;
}) {
  const [tab, setTab] = useState<BioTab>('dashboard');
  const [entities, setEntities] = useState<BioEntity[]>([]);
  const [entityFilter, setEntityFilter] = useState<string | null>(null);
  const [cardFilterEntity, setCardFilterEntity] = useState<string | null>(null);
  const [showEntryModal, setShowEntryModal] = useState(false);
  const [showIntakeModal, setShowIntakeModal] = useState(false);
  const [showAssistant, setShowAssistant] = useState(false);
  const [prefillCard, setPrefillCard] = useState<{ front: string; back?: string; entry_id?: string } | null>(null);
  const [searchQ, setSearchQ] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchResults, setSearchResults] = useState<{ entities: BioEntity[]; entries: BioEntry[] } | null>(null);
  const [requestedEntry, setRequestedEntry] = useState<{ entry: BioEntry; seq: number } | null>(null);

  const refreshEntities = () => bioApi.listEntities().then((r) => setEntities(r.entities));
  useEffect(() => {
    refreshEntities();
  }, []);

  useEffect(() => {
    if (!searchQ.trim()) {
      setSearchResults(null);
      return;
    }
    const t = setTimeout(() => {
      bioApi.search(searchQ.trim()).then((r) => setSearchResults(r));
    }, 260);
    return () => clearTimeout(t);
  }, [searchQ]);

  const goToEntity = (id: string) => {
    setEntityFilter(id);
    setTab('entities');
    setSearchOpen(false);
    setSearchQ('');
  };

  const openEntityInKnowledge = (id: string) => {
    setEntityFilter(id);
    setTab('knowledge');
  };

  const openEntryInKnowledge = (entry: BioEntry) => {
    setEntityFilter(null);
    setRequestedEntry({ entry, seq: Date.now() + Math.floor(Math.random() * 1000) });
    setTab('knowledge');
    setSearchOpen(false);
    setSearchQ('');
  };

  useEffect(() => {
    if (!requestedEntryId) return;
    let active = true;
    bioApi.getEntry(requestedEntryId.entryId)
      .then((entry) => { if (active) openEntryInKnowledge(entry); })
      .catch((error) => { if (active) notify(`Не удалось открыть заметку: ${error?.message || error}`); })
      .finally(() => { if (active) onEntryRequestConsumed(); });
    return () => { active = false; };
  }, [requestedEntryId?.seq]);

  const createEntryFromDashboard = () => {
    setShowEntryModal(true);
  };

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0e1116] text-[#e6e9ef]">
      <div className="h-[3px] w-full shrink-0 brand-accent-bar" />
      <header className="px-4 sm:px-6 py-2.5 flex flex-wrap items-center gap-3 border-b border-white/[0.06] shrink-0">
        <button onClick={onExit} title="Назад в Уклад" className="text-xs sm:text-[13px] text-[#6c7687] hover:text-white transition">
          ← Уклад
        </button>
        <span className="font-bold text-[#aeb7c6]">Интересы</span>
        <span className="text-[11px] text-[#5b6473] hidden sm:inline">· База знаний</span>

        <div className="relative ml-auto w-full sm:w-72">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#6b7383]" />
          <input
            value={searchQ}
            onChange={(e) => setSearchQ(e.target.value)}
            onFocus={() => setSearchOpen(true)}
            onBlur={() => setTimeout(() => setSearchOpen(false), 150)}
            placeholder="Поиск по всей базе знаний…"
            className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-[#e6e9ef] placeholder-[#6b7383] focus:outline-none focus:border-[#6fae8f]/50"
          />
          {searchOpen && searchResults && (searchResults.entities.length > 0 || searchResults.entries.length > 0) && (
            <div className="absolute z-30 mt-1 w-full max-h-80 overflow-y-auto rounded-xl bg-[#161a22] border border-white/10 shadow-2xl">
              {searchResults.entities.length > 0 && (
                <div className="p-2">
                  <div className="text-[10px] uppercase tracking-wide text-[#6b7383] px-2 py-1">Темы и увлечения</div>
                  {searchResults.entities.map((e) => (
                    <button key={e.id} onMouseDown={() => goToEntity(e.id)} className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-white/5 text-left text-xs text-[#c3cad8]">
                      <span>{e.icon}</span> {e.name}
                    </button>
                  ))}
                </div>
              )}
              {searchResults.entries.length > 0 && (
                <div className="p-2 border-t border-white/5">
                  <div className="text-[10px] uppercase tracking-wide text-[#6b7383] px-2 py-1">Записи</div>
                  {searchResults.entries.map((e) => (
                    <button
                      key={e.id}
                      onMouseDown={() => openEntryInKnowledge(e)}
                      className="w-full px-2 py-1.5 rounded-lg hover:bg-white/5 text-left text-xs text-[#c3cad8] truncate block"
                    >
                      {e.title || e.content.slice(0, 50)}
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
        <ExportMenu notify={notify} />
        <button
          onClick={() => setShowAssistant(true)}
          title="Атлас — ИИ-агент раздела"
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-[#07080b] hover:brightness-110 transition"
          style={{ background: 'var(--brand-grad)' }}
        >
          <Bot className="w-3.5 h-3.5" /> Атлас
        </button>
        <button
          onClick={() => setShowEntryModal(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#6fae8f] text-[#06110c] hover:brightness-110"
        >
          <PlusCircle className="w-3.5 h-3.5" /> Новая запись
        </button>
      </header>

      <div className="flex-1 min-h-0 flex overflow-hidden">
        <nav className="w-52 shrink-0 border-r border-white/[0.06] py-4 px-2 hidden md:flex flex-col gap-0.5 overflow-y-auto">
          {NAV.map((item) => (
            <button
              key={item.id}
              onClick={() => {
                setTab(item.id);
                if (item.id !== 'entities') setEntityFilter(null);
              }}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm transition text-left ${
                tab === item.id ? 'bg-white/[0.1] text-white font-semibold' : 'text-[#9aa3b2] hover:bg-white/[0.05] hover:text-white'
              }`}
            >
              <item.icon className="w-4 h-4" />
              {item.label}
            </button>
          ))}
        </nav>
        {/* mobile tab bar */}
        <div className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#12151b] border-t border-white/10 flex overflow-x-auto">
          {NAV.map((item) => (
            <button
              key={item.id}
              onClick={() => {
                setTab(item.id);
                if (item.id !== 'entities') setEntityFilter(null);
              }}
              className={`flex-1 min-w-[72px] flex flex-col items-center gap-0.5 py-2 text-[10px] ${tab === item.id ? 'text-white' : 'text-[#767f91]'}`}
            >
              <item.icon className="w-4 h-4" />
              {item.label}
            </button>
          ))}
        </div>

        <main className="flex-1 min-w-0 overflow-hidden p-4 sm:p-6 pb-16 md:pb-6">
          {tab === 'dashboard' && (
            <Dashboard
              onNavigate={(t) => setTab(t)}
              onQuickAddEntry={createEntryFromDashboard}
              onQuickAddIntake={() => setShowIntakeModal(true)}
              onOpenEntry={openEntryInKnowledge}
            />
          )}
          {tab === 'knowledge' && (
            <KnowledgeBaseView
              entities={entities}
              notify={notify}
              onRefreshEntities={refreshEntities}
              filterEntityId={entityFilter}
              onClearEntityFilter={() => setEntityFilter(null)}
              onOpenEntity={goToEntity}
              onOpenReader={onOpenReader}
              requestedEntry={requestedEntry}
              onRequestConsumed={() => setRequestedEntry(null)}
              onMakeCard={(entry) => {
                setPrefillCard({ front: entry.title || entry.content.slice(0, 80), back: entry.content, entry_id: entry.id });
                setTab('cards');
              }}
            />
          )}
          {tab === 'entities' && (
            <EntitiesView
              entities={entities}
              onRefresh={refreshEntities}
              notify={notify}
              openEntity={entityFilter}
              onOpenKnowledge={openEntityInKnowledge}
            />
          )}
          {tab === 'diary' && <DiaryView entities={entities} notify={notify} />}
          {tab === 'graph' && <GraphView entities={entities} onOpenEntity={goToEntity} onOpenEntry={openEntryInKnowledge} notify={notify} />}
          {tab === 'mindmaps' && <MindMapsView notify={notify} />}
          {tab === 'cards' && (
            <FactCardsView
              entities={entities}
              notify={notify}
              filterEntityId={cardFilterEntity}
              prefillCard={prefillCard}
              onConsumePrefill={() => setPrefillCard(null)}
            />
          )}
        </main>
      </div>

      {showEntryModal && (
        <EntryModal
          entities={entities}
          defaultEntityIds={entityFilter ? [entityFilter] : undefined}
          onClose={() => setShowEntryModal(false)}
          onSave={async (payload) => {
            await bioApi.createEntry(payload);
            notify('Добавлено в базу знаний');
            refreshEntities();
          }}
        />
      )}
      {showIntakeModal && (
        <IntakeModal
          entities={entities}
          onClose={() => setShowIntakeModal(false)}
          onSave={async (payload) => {
            await bioApi.createIntake(payload);
            notify('Активность записана в дневник');
          }}
        />
      )}
      {showAssistant && <AssistantDrawer scope="biohacking" onClose={() => setShowAssistant(false)} />}
    </div>
  );
}

function ExportMenu({ notify }: { notify: (m: string) => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);

  const runVaultSync = async () => {
    setBusy(true);
    try {
      const res = await bioApi.exportVaultMarkdown();
      if (res) notify(`Markdown-бэкап обновлён: ${res.path} (${res.files} файлов)`);
      else notify('В офлайн-режиме нет диска сервера — используйте «Скачать файл»');
    } catch (e: any) {
      notify(e.message || 'Не удалось выгрузить в Markdown');
    } finally {
      setBusy(false);
      setOpen(false);
    }
  };

  const runDownload = async () => {
    setBusy(true);
    try {
      await bioApi.downloadBackup();
      notify('Файл бэкапа скачан');
    } catch (e: any) {
      notify(e.message || 'Не удалось скачать бэкап');
    } finally {
      setBusy(false);
      setOpen(false);
    }
  };

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((v) => !v)}
        disabled={busy}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white/10 text-white hover:bg-white/15 border border-white/10 disabled:opacity-50"
      >
        <Download className="w-3.5 h-3.5" /> Экспорт
      </button>
      {open && (
        <div className="absolute right-0 z-30 mt-1 w-64 rounded-xl bg-[#161a22] border border-white/10 shadow-2xl p-1.5">
          <button onClick={runVaultSync} className="w-full flex items-start gap-2 px-2.5 py-2 rounded-lg hover:bg-white/5 text-left">
            <FolderOutput className="w-4 h-4 text-[#9ad1c9] mt-0.5 shrink-0" />
            <span>
              <span className="block text-xs font-medium text-white">Markdown-бэкап на диск</span>
              <span className="block text-[10px] text-[#8891a3]">Обновит data/bio_vault — читаемые .md файлы, можно открыть в Obsidian</span>
            </span>
          </button>
          <button onClick={runDownload} className="w-full flex items-start gap-2 px-2.5 py-2 rounded-lg hover:bg-white/5 text-left">
            <FileDown className="w-4 h-4 text-[#9ad1c9] mt-0.5 shrink-0" />
            <span>
              <span className="block text-xs font-medium text-white">Скачать файл (.zip / .json)</span>
              <span className="block text-[10px] text-[#8891a3]">Полный снимок данных одним файлом — для переноса или ручного бэкапа</span>
            </span>
          </button>
        </div>
      )}
    </div>
  );
}
