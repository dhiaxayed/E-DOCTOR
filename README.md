# Assistant virtuel de prise de rendez-vous

Ce projet Next.js ajoute un widget de chatbot intelligent conçu comme « deuxième secrétaire » pour un cabinet médical. Lorsque le secrétariat est injoignable, le chatbot recueille les informations essentielles du patient, propose un créneau, puis enregistre la demande dans un registre commun marqué comme **« en attente de confirmation finale »** afin que le secrétariat puisse rappeler et valider définitivement.

Le registre partagé est maintenant un fichier Excel (`data/appointments.xlsx`) utilisé en commun par :

- l'assistante virtuelle côté patient ;
- l'assistant admin/secrétariat côté back-office (`/secretariat`).

Le mode de stockage est maintenant **verrouillé sur Excel** pour garantir que toute écriture passe toujours par le classeur partagé (sans bascule Prisma).

## Workflow professionnel (cas réel secrétariat indisponible)

1. Le patient échange avec l'assistant IA.
2. L'IA vérifie les disponibilités dans le planning Excel partagé.
3. L'IA propose les créneaux libres et demande explicitement la confirmation: "voulez-vous que je réserve ?".
4. Si le patient confirme, l'IA enregistre la réservation.
5. Le secrétariat voit l'historique complet des actions IA dans le dashboard, rappelle le patient, puis passe le statut dédié `final_validated` ("finalement validé après appel patient").

## Garanties Excel en mode production

- Ecriture append-only: l'application ajoute de nouvelles lignes d'événements et n'écrase pas les cellules déjà remplies.
- Protection anti double réservation: un créneau déjà actif (`pending_confirmation`, `confirmed`, `scheduled`) est bloqué.
- Journal d'audit complet: chaque action IA/secretariat est tracée (`appointments_audits`).
- Structure mensuelle professionnelle: onglets `planning-YYYY-MM` pour un suivi clair par mois.
- Vue exportable: `/api/appointments/export` fournit le fichier Excel partagé à l'équipe.
- Mise en forme professionnelle: en-têtes colorés, lignes alternées, auto-filtres, colonnes dimensionnées et statuts colorés.
- Dashboard hebdomadaire intégré: sheet `dashboard-weekly` avec comparatif des semaines (nouvelles demandes, validations finales, annulations, taux de conversion, tendance).

## Politique d'archivage automatique (rotation mensuelle)

- Rotation automatique activée par défaut: les événements anciens sont sortis du fichier principal.
- Conservation configurable: `APPOINTMENTS_ARCHIVE_RETENTION_MONTHS` (par défaut `3`).
- Dossier d'archives configurable: `APPOINTMENTS_ARCHIVE_DIR` (par défaut `data/archives`).
- Activation/désactivation: `APPOINTMENTS_ARCHIVE_ROTATION=true|false`.
- Export horodaté manuel: `/api/appointments/export/archive`.

Exemple `.env.local`:

```env
APPOINTMENTS_ARCHIVE_ROTATION=true
APPOINTMENTS_ARCHIVE_RETENTION_MONTHS=3
APPOINTMENTS_ARCHIVE_DIR=data/archives
```

## Graphiques Excel natifs via template .xlsx

Le moteur peut charger un template Excel contenant de vrais graphiques natifs (colonnes/courbes) et alimenter automatiquement les données hebdomadaires.

- Chemin du template: `APPOINTMENTS_TEMPLATE_PATH` (par défaut `data/templates/appointments-dashboard-template.xlsx`).
- Sheet attendu pour les données des graphes: `chart-data`.
- Sheet dashboard attendu: `dashboard-weekly` (vos graphiques peuvent pointer vers `chart-data`).

Exemple `.env.local`:

```env
APPOINTMENTS_TEMPLATE_PATH=data/templates/appointments-dashboard-template.xlsx
```

Conseil pratique: créez une fois votre template avec les graphiques Excel natifs (dans Excel Desktop), liez les séries à `chart-data`, puis laissez l'application mettre à jour cette feuille automatiquement.

## LLM free (Nemotron via OpenRouter)

Le chatbot supporte la commande `/ask` pour interroger un LLM tout en gardant le flux de réservation.

- Endpoint backend: `/api/assistant/llm`
- Modèle par défaut: `nvidia/nemotron-3-super-120b-a12b:free`
- Variables requises:

```env
OPENROUTER_API_KEY=sk-or-xxx
OPENROUTER_MODEL=nvidia/nemotron-3-super-120b-a12b:free
```

Exemple côté utilisateur dans le chat:

```text
/ask Quelle est la difference entre anxiete et stress ?
```

## Fonctionnalités principales

- ✅ Widget flottant "Assistant" sur chaque page, avec interface conversationnelle guidée.
- ✅ Collecte structurée du nom, des coordonnées, du motif, de la date et de l'heure souhaitées.
- ✅ Validation immédiate des formats (date AAAA-MM-JJ, heure HH:mm) et messages de correction.
- Verification des jours ouverts et des horaires disponibles avant l'enregistrement.
- ✅ Détection des conflits : un créneau déjà réservé est refusé et l'assistant suggère de proposer un autre horaire.
- ✅ Enregistrement des rendez-vous via l'API `/api/appointments` avec statut `pending_confirmation`.
- ✅ Notifications toast côté client pour informer l'utilisateur du succès ou d'éventuelles erreurs.
- ✅ Tableau de bord `/secretariat` pour confirmer, planifier ou annuler les demandes, protégé par authentification Basic.
- ✅ Persistance partagée dans un classeur Excel (`data/appointments.xlsx`) avec journal d'audit.
- ✅ Export du planning via `/api/appointments/export` pour partage direct avec l'équipe.
- ✅ API d'audit dédiée (`/api/appointments/audits`) pour afficher toutes les actions IA/secrétariat dans le dashboard admin.
- Prisma reste supporté en option si `DATABASE_URL` est défini.

## Architecture et choix techniques

| Couche | Implémentation | Détails |
| --- | --- | --- |
| Front | `components/chatbot-widget.tsx` | Composant client React/Next 14, animations Framer Motion, composants shadcn/ui. Flux conversationnel piloté par un mini state machine. |
| API | `app/api/appointments/route.ts` | Route handlers Next.js (GET/POST/PATCH) avec validation Zod, inspirée des bonnes pratiques Vercel AI SDK pour fiabiliser les messages entrants. |
| Disponibilites | `app/api/availability/route.ts` + `lib/scheduling.ts` | Calcule les horaires disponibles et les jours ouverts. |
| Donnees | `lib/appointments.ts` | Persistance hybride : Excel partagé par défaut (création automatique + audit), Prisma optionnel si `DATABASE_URL` est fourni. |
| Back-office | `app/secretariat/page.tsx` & `app/secretariat/secretariat-dashboard.tsx` | Tableau de bord React (client) pour visualiser les demandes, avec rafraîchissement et actions (confirmation, planification, annulation, réouverture). |
| Sécurité | `middleware.ts` | Authentification Basic optionnelle sur `/secretariat` via `SECRETARIAT_BASIC_USER` & `SECRETARIAT_BASIC_PASS`.
| UI globale | `app/layout.tsx` | Injection du `<Toaster />` afin d'afficher les notifications. |

> ℹ️ Les recommandations du [Vercel AI SDK](https://sdk.vercel.ai) (Context7) ont servi de guide : validation stricte côté serveur, séparation claire des responsabilités et possibilité d'évoluer vers des messages persistants/streaming.

## Lancer le projet en local

1. Installer les dependances :

   ```powershell
   pnpm install
   ```

2. (Optionnel) Créer un fichier `.env.local` pour personnaliser le chemin du fichier Excel partagé :

   ```env
   APPOINTMENTS_EXCEL_PATH=data/appointments.xlsx
   ```

   Pour activer les emails, configurez aussi les variables `SMTP_*` et `CONTACT_TO`. Sans cela, le formulaire reste en mode demo.

3. Lancer le serveur de developpement :

   ```powershell
   pnpm dev
   ```

4. Naviguer sur http://localhost:3000 et ouvrir le widget "Assistant" (bouton en bas a droite).

Vous pouvez ajuster les horaires dans `.env.local` via `APPOINTMENT_START_TIME`, `APPOINTMENT_END_TIME`, `APPOINTMENT_WEEKDAYS` et `APPOINTMENT_DURATION_MINUTES`.

Le fichier Excel est créé automatiquement lors de la première consultation des rendez-vous.

### PostgreSQL rapide (Neon) - optionnel

1. Creez un projet gratuit sur https://neon.tech et copiez la connection string.
2. Mettez la valeur dans `DATABASE_URL` de `.env.local`.
3. Lancez `pnpm prisma db push` pour creer les tables.

Si `DATABASE_URL` est présent, l'application bascule automatiquement sur Prisma.

### Tableau de bord du secretariat (optionnel en local)

1. Définir les identifiants Basic Auth dans un fichier `.env.local` (non versionné) :

   ```env
   SECRETARIAT_BASIC_USER=docteur
   SECRETARIAT_BASIC_PASS=motdepasse-ultra-secret
   ```

   > 🔐 Ces variables sont lues côté middleware (Edge). Choisissez des valeurs fortes en production.

2. Relancer le serveur de développement (`pnpm dev`).

3. Ouvrir http://localhost:3000/secretariat : le navigateur demandera l'identifiant/mot de passe définis ci-dessus. Une fois authentifié, vous pourrez :
   - filtrer les rendez-vous par statut (en attente, confirmés, planifiés, annulés) ;
   - confirmer un créneau (statut `confirmed`), le marquer comme planifié (`scheduled`) ou l'annuler (`cancelled`) ;
   - réouvrir un rendez-vous annulé, afin que le chatbot puisse le reproposer.

> ⚠️ L'authentification Basic est un garde-fou minimal. Pour un déploiement réel, coupler cette page à un SSO professionnel, Auth.js ou toute solution qui apporte de l'audit, de la gestion des comptes et une protection CSRF.

## Preparer une mise en production

1. **Stockage de rendez-vous** :
   - Mode simple: conserver `data/appointments.xlsx` dans un espace partagé d'équipe (OneDrive/SharePoint).
   - Mode evolutif: activer PostgreSQL + Prisma via `DATABASE_URL`.
   - Mettre en place des sauvegardes automatiques du classeur ou de la base selon le mode choisi.

2. **Email (SMTP)** :
   - Configurer `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` et `CONTACT_TO`.
   - Utiliser un fournisseur SMTP (Gmail App Password, Brevo, Mailgun, etc).

3. **IA conversationnelle** :
   - Connecter une LLM (OpenAI, Mistral, Claude) via [Vercel AI SDK](https://sdk.vercel.ai) pour gerer des dialogues moins scripts.
   - Mettre en place `validateUIMessages` et une base de connaissances si necessaire (FAQ, politiques de confidentialite).

4. **Securite & conformite** :
   - Authentifier l'acces aux API (OAuth, Auth.js) pour restreindre la modification des rendez-vous.
   - Chiffrer les donnees sensibles au repos, journaliser les actions, respecter RGPD.
   - Prevoir un webhook/SMS (Twilio, OVH) pour alerter le secretariat des qu'un creneau est en attente.

5. **Observabilite** :
   - Ajouter de la telemetrie (OpenTelemetry, Logtail) pour suivre les conversations et detecter les abandons.
   - Monitorer les taux de conversion (prise de rendez-vous confirmee vs non confirmee).

## Prochaines améliorations suggérées

- Intégration d'un agenda externe (Google Calendar, Calendly) avec synchronisation bidirectionnelle.
- Déduplication automatique des patients via numéro de téléphone + e-mail.
- Support multilingue et détection automatique de la langue du patient.
- Gestion avancee des creneaux (feries, exceptions, plages personnalisees).
- Notifications temps réel (WebSocket, Pusher, Ably) pour pousser les nouveaux rendez-vous vers le secrétariat sans rafraîchir.

## Structure des données

```jsonc
{
  "id": "uuid",
  "patientName": "string",
  "contactPhone": "string | undefined",
  "contactEmail": "string | undefined",
  "reason": "string | undefined",
  "notes": "string | undefined",
  "slot": { "date": "YYYY-MM-DD", "time": "HH:mm" },
  "status": "pending_confirmation" | "scheduled" | "confirmed" | "cancelled",
  "requiresFinalConfirmation": true,
  "createdAt": "ISO",
  "updatedAt": "ISO"
}
```

Cette base peut être enrichie (état de relance, personne qui a confirmé, etc.).

---

**Résumé** : ce socle pose les fondations d'un assistant virtuel fiable. Il reste volontairement simple pour un développement local, tout en détaillant les évolutions nécessaires à une mise en production robuste.
