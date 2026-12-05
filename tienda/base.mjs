import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { crearRepositorio } from './repositorio.mjs'

export function abrirBase(ruta) {
  if (ruta !== ':memory:') mkdirSync(dirname(ruta), { recursive: true })
  const db = new DatabaseSync(ruta)
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS migraciones_locales (archivo TEXT PRIMARY KEY);
  `)

  function transaccion(operacion) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const resultado = operacion()
      db.exec('COMMIT')
      return resultado
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }

  const carpeta = new URL('../migraciones/', import.meta.url)
  const migraciones = readdirSync(carpeta).filter(archivo => archivo.endsWith('.sql')).sort()
  const aplicada = db.prepare('SELECT 1 FROM migraciones_locales WHERE archivo = ?')
  const aplicar = db.prepare('INSERT INTO migraciones_locales (archivo) VALUES (?)')
  if (migraciones.some(archivo => !aplicada.get(archivo))) {
    transaccion(() => {
      for (const archivo of migraciones) {
        if (aplicada.get(archivo)) continue
        db.exec(readFileSync(new URL(archivo, carpeta), 'utf8'))
        aplicar.run(archivo)
      }
    })
  }

  function preparar(sql, parametros = []) {
    const sentencia = db.prepare(sql)
    return {
      bind: (...valores) => preparar(sql, valores),
      first: () => sentencia.get(...parametros) ?? null,
      all: () => ({ results: sentencia.all(...parametros) }),
      run: () => ({ meta: { changes: sentencia.run(...parametros).changes } }),
      ejecutarLote() {
        return sentencia.columns().length ? this.all() : this.run()
      },
    }
  }

  return crearRepositorio({
    prepare: preparar,
    batch: sentencias => transaccion(() => sentencias.map(sentencia => sentencia.ejecutarLote())),
  }, () => db.close())
}
