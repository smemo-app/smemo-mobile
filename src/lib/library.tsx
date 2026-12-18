import { createContext, useContext, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react';

export type Period = 'all' | 'today' | 'week';
export type Scope = { folder: string; period: Period };
export const allSessions: Scope = { folder: '', period: 'all' };
export const periods: { value: Period; label: string }[] = [
  { value: 'all', label: 'Immer' }, { value: 'today', label: 'Heute' }, { value: 'week', label: '7 Tage' },
];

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
