import { BackupPanel } from './BackupPanel'
import { useEffect, useRef, useState } from 'react'
import { isAdmin } from '../utils/priceShare'
import { SharedData } from './SharedData'
import type { Session } from '@supabase/supabase-js'
import {
  sendLoginLink,
  signInWithGoogle,
  signOut,
  supabase,
  syncOnce,
  type SyncStatus,
} from '../utils/cloudSync'
import { NavIcon } from './NavIcon'
import { SaveReminder } from './SaveReminder'

/** Bouton « Synchro » : connexion par e-mail et synchronisation PC ↔ téléphone. */
export function CloudSync({ owned = 0 }: { owned?: number }) {
  const [session, setSession] = useState<Session | null>(null)
  /** Tant qu'on ne sait pas si un compte est ouvert, on n'affiche pas de rappel. */
  const [sessionKnown, setSessionKnown] = useState(false)
  const [status, setStatus] = useState<SyncStatus>({ state: 'off' })
  const [open, setOpen] = useState(false)
  const [email, setEmail] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [admin, setAdmin] = useState(false)
  const [showData, setShowData] = useState(false)

  useEffect(() => {
    if (!session) return
    let alive = true
    void isAdmin().then((yes) => alive && setAdmin(yes))
    return () => {
      alive = false
    }
  }, [session])
  const busy = useRef(false)

  useEffect(() => {
    const sb = supabase()
    sb.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setSessionKnown(true)
    })
    const { data } = sb.auth.onAuthStateChange((_event, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])

  const pendingReload = useRef(false)
  useEffect(() => {
    if (!session) {
      setStatus({ state: 'off' })
      return
    }
    let stopped = false
    const run = async () => {
      if (busy.current || stopped) return
      // Scan en cours (caméra allumée) : jamais de rechargement, il effaçait tout.
      const scanning = () => Array.from(document.querySelectorAll('video')).some((v) => !v.paused && v.srcObject)
      if (pendingReload.current) {
        if (!scanning()) window.location.reload()
        return
      }
      busy.current = true
      try {
        const { changedLocal, at } = await syncOnce(session)
        if (changedLocal) {
          // Données reçues de l'autre appareil : on recharge pour les afficher
          // (après le scan s'il y en a un en cours).
          if (scanning()) {
            pendingReload.current = true
            setStatus({ state: 'ok', at })
            return
          }
          window.location.reload()
          return
        }
        setStatus({ state: 'ok', at })
      } catch (e) {
        setStatus({ state: 'error', message: e instanceof Error ? e.message : String(e) })
      } finally {
        busy.current = false
      }
    }
    setStatus({ state: 'syncing' })
    void run()
    const timer = window.setInterval(run, 10_000)
    const onVisible = () => {
      if (document.visibilityState === 'visible') void run()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      stopped = true
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [session])

  const label =
    status.state === 'ok'
      ? 'Synchronisé'
      : status.state === 'syncing'
        ? 'Synchro…'
        : status.state === 'error'
          ? 'Erreur de synchro'
          : 'Synchroniser'

  return (
    <div className="cloud-sync">
      <button
        type="button"
        className={`tab cloud-sync-btn is-${status.state}`}
        onClick={() => setOpen((v) => !v)}
        title="Synchroniser PC et téléphone"
      >
        <NavIcon name="cloud" />
        <span className="tab-label">{label}</span>
      </button>
      {sessionKnown && !session && !open ? (
        <SaveReminder
          owned={owned}
          onConnect={() => {
            window.scrollTo({ top: 0 })
            setOpen(true)
          }}
        />
      ) : null}
      {open ? (
        <div className="cloud-sync-panel" role="dialog" aria-label="Synchronisation">
          <button
            type="button"
            className="cloud-sync-close"
            onClick={() => setOpen(false)}
            aria-label="Fermer"
          >
            ✕
          </button>
          {session ? (
            <>
              <strong>Collection synchronisée</strong>
              <p className="muted">
                Connecté avec <b>{session.user.email}</b>. Ta collection, tes listes et l’historique
                du classeur se synchronisent tout seuls entre tes appareils.
              </p>
              {status.state === 'ok' ? (
                <p className="muted">
                  Dernière synchro : {new Date(status.at).toLocaleString('fr-FR')}
                </p>
              ) : null}
              {status.state === 'error' ? <p className="cloud-sync-err">{status.message}</p> : null}
              {admin && session ? (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    setOpen(false)
                    setShowData(true)
                  }}
                >
                  Données partagées et visites
                </button>
              ) : null}
              <button
                type="button"
                className="btn ghost"
                onClick={() => {
                  void signOut()
                  setSent(false)
                }}
              >
                Se déconnecter
              </button>
            </>
          ) : sent ? (
            <>
              <strong>Regarde tes e-mails</strong>
              <p className="muted">
                Un lien de connexion a été envoyé à <b>{email}</b>. Ouvre-le sur cet appareil, puis
                fais pareil sur ton autre appareil avec la même adresse.
              </p>
              <button type="button" className="btn ghost" onClick={() => setSent(false)}>
                Changer d’adresse
              </button>
            </>
          ) : (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                setError(null)
                sendLoginLink(email.trim())
                  .then(() => setSent(true))
                  .catch((err) => setError(err instanceof Error ? err.message : String(err)))
              }}
            >
              <strong>Synchroniser PC et téléphone</strong>
              <p className="muted">
                Connecte-toi avec le même compte sur chaque appareil, et ta collection sera la même
                partout.
              </p>
              <button
                type="button"
                className="btn cloud-google"
                onClick={() => {
                  setError(null)
                  signInWithGoogle().catch((err) =>
                    setError(err instanceof Error ? err.message : String(err)),
                  )
                }}
              >
                <span aria-hidden="true" className="cloud-google-g">
                  G
                </span>{' '}
                Continuer avec Google
              </button>
              <p className="muted cloud-or">ou recevoir un lien par e-mail</p>
              <input
                type="email"
                required
                placeholder="ton@email.fr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
              <button type="submit" className="btn ghost">
                Recevoir le lien
              </button>
              {error ? <p className="cloud-sync-err">{error}</p> : null}
            </form>
          )}
          {/* Sauvegarde manuelle : la ceinture de sécurité si la synchro écrase quelque chose. */}
          <BackupPanel />
        </div>
      ) : null}
      {showData ? <SharedData onClose={() => setShowData(false)} /> : null}
    </div>
  )
}
