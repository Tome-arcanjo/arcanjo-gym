import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { currentYear, exportData, importData, olderSessions, resetAll } from '../db';
import { LIMITS, validateBackup } from '../backup';
import { toISODate } from '../utils';

export function Data() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState('');
  const year = currentYear();
  const oldCount = useLiveQuery(() => olderSessions(year).count(), [year]);

  const doExport = async () => {
    const data = await exportData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `arcanjo-gym-backup-${toISODate(new Date())}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    setMsg('Backup exportado.');
  };

  const doImport = async (file: File) => {
    // 1) tamanho e formato  2) validação completa  3) só então pede confirmação e substitui
    if (file.size > LIMITS.fileBytes) {
      setMsg(`Arquivo grande demais (máximo ${LIMITS.fileBytes / 1024 / 1024} MB). Nada foi importado.`);
      return;
    }
    let data: unknown;
    try {
      data = JSON.parse(await file.text());
    } catch {
      setMsg('O arquivo não é um JSON válido. Nada foi importado.');
      return;
    }
    try {
      validateBackup(data);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Backup inválido. Nada foi importado.');
      return;
    }
    if (!confirm('Importar vai SUBSTITUIR todos os dados atuais. Continuar?')) return;
    try {
      await importData(data);
      setMsg('Backup importado com sucesso.');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Falha ao importar. Nada foi alterado.');
    }
  };

  return (
    <div className="stack">
      <header className="page-header">
        <h1>Dados</h1>
      </header>

      <section className="card stack-sm">
        <h2>Backup</h2>
        <p className="muted">
          Seus dados ficam salvos apenas neste navegador. Exporte um backup de vez em quando para não perder o histórico.
        </p>
        <div className="toolbar">
          <button type="button" className="btn btn-primary" onClick={doExport}>
            Exportar backup (.json)
          </button>
          <button type="button" className="btn btn-outline" onClick={() => fileRef.current?.click()}>
            Importar backup
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) doImport(f);
              e.target.value = '';
            }}
          />
        </div>
        {msg && (
          <p role="status" className="small">
            {msg}
          </p>
        )}
      </section>

      <section className="card stack-sm">
        <h2>Anos anteriores</h2>
        <p className="muted">
          Os registros de treino são anuais: a cada 1º de janeiro as telas e os cálculos recomeçam do zero. Os
          registros de anos anteriores continuam guardados (e entram no backup) até você apagá-los.
        </p>
        <p>
          <strong>{oldCount ?? 0}</strong> registro(s) antes de {year}.
        </p>
        <div>
          <button
            type="button"
            className="btn btn-danger-ghost"
            disabled={!oldCount}
            onClick={async () => {
              if (!confirm(`Apagar ${oldCount} registro(s) de anos anteriores a ${year}? Exporte um backup antes.`)) return;
              await olderSessions(year).delete();
              setMsg('Registros de anos anteriores apagados.');
            }}
          >
            Apagar registros de anos anteriores
          </button>
        </div>
      </section>

      <section className="card stack-sm danger-zone">
        <h2>Zona de perigo</h2>
        <p className="muted">Apaga treinos, histórico e exercícios criados, e restaura a base padrão.</p>
        <div>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => confirm('Apagar TODOS os dados? Essa ação não pode ser desfeita.') && resetAll()}
          >
            Apagar tudo
          </button>
        </div>
      </section>
    </div>
  );
}
