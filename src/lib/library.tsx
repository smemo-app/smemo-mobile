import { createContext, useContext, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';

export type Period = 'all' | 'today' | 'week';
export type Scope = { folder: string; period: Period };
export const allSessions: Scope = { folder: '', period: 'all' };

export function periodOptions(t: (key: string) => string): { value: Period; label: string }[] {
  return [
    { value: 'all', label: t('period.all') },
    { value: 'today', label: t('period.today') },
    { value: 'week', label: t('period.week') },
  ];
}

export function periodLabel(t: (key: string) => string, period: Period): string {
  return t(period === 'all' ? 'period.all' : period === 'today' ? 'period.today' : 'period.week');
}

type Library = {
  scope: Scope;
  setScope: Dispatch<SetStateAction<Scope>>;
  // null means browsing. An empty array means selection mode without any checked rows.
  selection: string[] | null;
  setSelection: Dispatch<SetStateAction<string[] | null>>;
  notice: string;
  setNotice: (message: string) => void;
};

const LibraryContext = createContext<Library | null>(null);

export function LibraryProvider({ children }: { children: ReactNode }) {
  const [scope, setScope] = useState(allSessions);
  const [selection, setSelection] = useState<string[] | null>(null);
  const [notice, setNotice] = useState('');
  return <LibraryContext.Provider value={{ scope, setScope, selection, setSelection, notice, setNotice }}>
    {children}
  </LibraryContext.Provider>;
}

export function useLibrary() {
  const value = useContext(LibraryContext);
  if (!value) throw new Error('LibraryProvider fehlt.');
  return value;
}
