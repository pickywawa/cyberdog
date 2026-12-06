<div align="center">

### 🌐 **[pickywawa.github.io/cyberdog](https://pickywawa.github.io/cyberdog/)**
**Site web · captures · comparatifs · téléchargements**

<img src="docs/logo.png" alt="Cyberdog" width="128" height="128">

# Cyberdog

**Tous vos serveurs SSH dans une seule belle fenêtre.**<br>
Une alternative gratuite et open source à Cyberduck, WinSCP et Termius : explorateur SFTP, terminal intégré, tableau de bord de santé des serveurs et scripts en un clic. Parle aussi FTP, S3, Azure, WebDAV et les drives cloud. Pour macOS, Windows et Linux.

[**🌐 Site web**](https://pickywawa.github.io/cyberdog/) · [**⬇️ Télécharger**](https://github.com/pickywawa/cyberdog/releases/latest) · [**Alternative à Cyberduck**](https://pickywawa.github.io/cyberdog/fr/alternative-cyberduck.html) · [**Alternative à WinSCP**](https://pickywawa.github.io/cyberdog/fr/alternative-winscp.html) · [**Alternative à Termius**](https://pickywawa.github.io/cyberdog/fr/alternative-termius.html)

![Plateformes](https://img.shields.io/badge/plateforme-macOS%20%7C%20Windows%20%7C%20Linux-5b6cff)
![Langues](https://img.shields.io/badge/langues-14-19c3d6)
![Licence](https://img.shields.io/badge/licence-MIT-2fbf71)

[English](README.md) · **Français**

[Protocoles](#-protocoles-pris-en-charge) · [Import](#-vous-venez-de-cyberduck-winscp-filezilla-ou-termius-) · [Explorateur](#-explorateur-de-fichiers) · [Serveurs](#-vos-serveurs) · [Éditeur](#-éditeur-intégré) · [Terminal](#-le-terminal-là-où-vous-travaillez) · [Actions rapides](#-actions-rapides) · [Outils serveur](#-outils-serveur) · [Paramètres](#-paramètres) · [Équipes](#-équipes-partage-et-coffres-de-secrets) · [Bastions](#-bastions-rebonds-ssh) · [Installation](#-installation) · [Sécurité](#-sécurité-et-vie-privée) · [Notes de version](#-notes-de-version)

<a href="https://pickywawa.github.io/cyberdog/"><img src="docs/demo.gif" alt="Tour de Cyberdog : régler un serveur pour ouvrir son terminal et lancer une action tout seul, l'ouvrir, vue scindée, modifier et enregistrer un fichier dans l'éditeur intégré, terminal, conteneurs Docker et logs en direct, action personnalisée avec formulaire, certificats TLS et clés SSH" width="100%"></a>

</div>

---

## ✨ Pourquoi Cyberdog ?

| | |
|---|---|
| 📁 **Un vrai explorateur de fichiers** | Naviguez sur un serveur comme dans un dossier local : colonnes triables, chemin cliquable, glisser-déposer, **copier / couper / coller entre serveurs**, une file de transferts qui demande quoi faire des fichiers existants, **recherche distante instantanée**, filtre par nom, **vue scindée**, propriétés, **archives créées et extraites sur le serveur** et **raccourcis clavier** pour tout. |
| ✍️ **Éditeur intégré** | Double-cliquez sur un fichier pour le modifier dans l'éditeur de VS Code, avec coloration syntaxique, onglets et vue scindée. Encodages et fins de ligne sont conservés tels quels. |
| 🖥️ **Terminal inclus** | Un clic ouvre un terminal SSH *sous* l'explorateur, déjà placé dans le dossier que vous parcourez — ou laissez-le s'ouvrir tout seul à l'ouverture du serveur. Fini la jonglerie entre fenêtres. |
| 📈 **La santé du serveur d'un coup d'œil** | En ligne/hors ligne, CPU, RAM, charge, disques avec alertes, uptime et latence SSH. |
| 🔄 **Synchronisation de dossiers** | Gardez un dossier local synchronisé avec le serveur : comparez avec un aperçu des fichiers ajoutés, modifiés et supprimés, ou laissez chaque enregistrement partir tout seul. |
| ⚙️ **Services, logs, Docker, Kubernetes et bases de données** | Démarrez/arrêtez/redémarrez les services `systemctl`, lisez et lancez vos **tâches cron et timers systemd**, suivez en direct `journalctl`, Nginx ou vos logs applicatifs (filtres par niveau, erreurs en évidence, recherches favorites), gérez vos conteneurs Docker (logs en direct, CPU/RAM, redémarrage, recréation, shell) , parcourez **Kubernetes** avec le `kubectl` du serveur et ouvrez les **bases de données** du serveur (PostgreSQL, MySQL / MariaDB, Redis). Testez et rechargez vos configurations nginx, Apache ou sshd depuis l’éditeur. |
| ⚡ **Actions rapides** | Enregistrez vos scripts bash une fois, lancez-les sur un serveur — ou sur **tous les serveurs ouverts** — en un clic. Les actions peuvent poser des questions (listes, texte, boutons), télécharger des fichiers, piloter Cyberdog et se lancer toutes seules à l'ouverture d'un serveur ou d'un terminal. |
| 🔌 **Nombreux protocoles** | SFTP, FTP/FTPS, S3 et compatibles (AWS, Google Cloud Storage, Backblaze B2, Wasabi…), Azure Blob et Files, WebDAV, SMB, Dropbox, OneDrive et Google Drive, dans le même explorateur. |
| 🛡️ **Bastions** | Atteignez les serveurs privés par un bastion réutilisable, avec test du trajet et vérification des empreintes. |
| 👥 **Équipes gratuites** | Partagez serveurs, scripts et chemins avec des rôles, des liens d'invitation et un historique. Le compte est facultatif. |
| 🔐 **Coffres de secrets** | 1Password, Bitwarden, HashiCorp Vault, AWS Secrets Manager, Azure Key Vault et cinq autres : les identifiants sont lus à la connexion. |
| 🔁 **Partagez votre configuration** | Export ZIP sélectif des groupes, serveurs, actions et chemins. Import depuis **Cyberduck, FileZilla, WinSCP, Transmit, WebSSH, MobaXterm, SecureCRT, PuTTY, Tabby, rclone** et votre configuration SSH, détectés tout seuls, mots de passe compris quand le logiciel le permet. |
| 🎨 **Pensé pour être beau** | 11 thèmes, 14 langues, barres de défilement discrètes, autant d'onglets de serveurs que vous voulez. |

---

## 🔌 Protocoles pris en charge

Chaque protocole s'ouvre dans le même explorateur, avec les mêmes onglets, la même vue scindée, la même recherche, le même glisser-déposer et le même gestionnaire de transferts. Le terminal, la santé, les services, les logs et Docker concernent les serveurs SSH.

| Protocole | Ce que vous obtenez |
|---|---|
| **SFTP / SSH** | Explorateur, terminal, tableau de santé, services, logs, Docker, processus, certificats SSL et clés SSH. Mot de passe, clé ou agent SSH, et rebond par un bastion (voir plus bas). |
| **FTP / FTPS** | TLS explicite ou implicite, option pour accepter les certificats auto-signés, envois en flux, permissions Unix (`SITE CHMOD`), jusqu'à trois connexions de contrôle en parallèle. |
| **S3 et compatibles** | AWS (profils `~/.aws`, IAM Identity Center, prise de rôle), Google Cloud Storage, Backblaze B2, Wasabi, DigitalOcean Spaces, Scaleway ou tout point d'accès personnalisé. Jetons de session, envois multipart au-delà de 64 Mo, adressage virtual-hosted et **liens partagés** (URL présignées, jusqu'à 7 jours). |
| **Azure Blob Storage** | Clé de compte, jeton SAS ou Microsoft Entra ID (principal de service, code d'appareil, Azure CLI), ainsi que des **liens partagés** SAS en lecture seule. |
| **Azure Files** | Partages de fichiers d'un compte de stockage Azure. |
| **WebDAV** | Authentification Basic, Digest et jeton Bearer, détection automatique du schéma, option pour accepter les certificats non approuvés. |
| **SMB / partages Windows** | Via le client SMB du système (`mount_smbfs` sur macOS, chemins UNC sous Windows). |
| **Dropbox, OneDrive, Google Drive** | Connexion OAuth dans votre navigateur. Saisissez l'identifiant client de votre propre application, ou utilisez celui fourni par les mainteneurs. |

FTP, S3, Azure, WebDAV et les drives cloud peuvent passer par un **proxy HTTP (CONNECT) ou SOCKS5**, avec identifiants facultatifs. Les transferts interrompus peuvent être **repris**, les fichiers copiés **d'un serveur à un autre** sans passer par le disque, et un **volet local** facultatif ouvre les fichiers de cet ordinateur à côté du serveur.

<img src="docs/screenshots/protocols.png" alt="Ajout d'un serveur S3 : fournisseur, point d'accès, région, bucket et identifiants" width="100%">
<img src="docs/screenshots/protocols-list.png" alt="Liste de serveurs mêlant SSH, S3, WebDAV, FTPS, Azure et Google Drive" width="100%">

---

## 🔁 Vous venez de Cyberduck, WinSCP, FileZilla ou Termius ?

Vos serveurs vous suivent en quelques clics, et vos habitudes ont simplement un autre nom :

| Vous utilisiez | Dans Cyberdog |
|---|---|
| Les signets de Cyberduck, *Modifier avec* | La liste des serveurs avec groupes et favoris, l'[éditeur intégré](#-éditeur-intégré), ou *Modifier avec…* qui renvoie chaque enregistrement |
| Les deux panneaux de WinSCP, *Garder le répertoire distant à jour* | La vue scindée et le volet local, la [synchronisation de dossiers](#synchronisation-de-dossiers) |
| Le gestionnaire de sites et la file de transferts de FileZilla | Les groupes, et une [file de transferts](#gestionnaire-de-transferts-et-navigation-distante) qui demande quoi faire des fichiers existants et sait reprendre |
| Les hôtes, snippets et rebonds de Termius | Les serveurs, les [actions rapides](#-actions-rapides) sur un ou tous les serveurs ouverts, les [bastions](#-bastions-rebonds-ssh) |

Les comparatifs disent aussi où les autres sont meilleurs : [Cyberdog et Cyberduck](https://pickywawa.github.io/cyberdog/fr/alternative-cyberduck.html) · [Cyberdog et WinSCP](https://pickywawa.github.io/cyberdog/fr/alternative-winscp.html) · [Cyberdog et Termius](https://pickywawa.github.io/cyberdog/fr/alternative-termius.html).

### Importer depuis d'autres logiciels

Cyberdog cherche les logiciels installés sur cet ordinateur : **Cyberduck**, **FileZilla**, **WinSCP**, **Transmit**, **WebSSH**, **MobaXterm**, **SecureCRT**, **PuTTY**, **Tabby**, **rclone** et votre **configuration SSH** (celle que lit VS Code Remote-SSH). La page d'accueil affiche une carte par logiciel avec le nombre de serveurs restant à importer (mise en avant tant qu'il en reste), et le menu d'import les liste aussi. Chacun peut aussi être lu depuis un fichier (*Importer → Depuis un fichier*), par exemple un INI WinSCP via [Outils → Exporter/Sauvegarder la configuration](https://winscp.net/eng/docs/config).

<img src="docs/screenshots/home.png" alt="Page d'accueil : cartes d'import pour Cyberduck, FileZilla, rclone et la configuration SSH, avec le nombre de serveurs en attente" width="100%">

Avant toute écriture, un **résumé** liste les nouveaux serveurs (cochés) et ceux déjà importés (décochés : cochez-les pour les mettre à jour au lieu d'en créer une copie). Les groupes et dossiers suivent, et SFTP, FTP/FTPS, S3, WebDAV, Azure et les stockages cloud sont reconnus.

<img src="docs/screenshots/import.png" alt="Résumé de l'import FileZilla : cinq serveurs cochés, avec leur groupe et les mots de passe récupérés" width="100%">

| Logiciel | Import auto | Mots de passe |
|---|---|---|
| Cyberduck | Oui | Non : ils sont dans le trousseau macOS |
| FileZilla | Oui | Oui, sauf avec mot de passe principal |
| WebSSH | Oui | Oui |
| VS Code / `~/.ssh/config` | Oui | Ce fichier n'en contient pas |
| Transmit | Oui | Non : ils sont dans le trousseau |
| WinSCP | Oui (Windows) | Oui, sauf avec mot de passe principal |
| rclone | Oui | Oui, y compris si la config est chiffrée (mot de passe demandé) |
| SecureCRT | Oui | Oui (phrase de passe demandée si besoin) |
| MobaXterm | Oui (Windows) | Oui, avec le mot de passe principal |
| PuTTY | Oui, et fichiers `.reg` | PuTTY n'en enregistre pas |
| Tabby | Oui | Non : ils sont dans son propre coffre |
| Termius, Commander One | Non | Termius chiffre ses hôtes sans proposer d'export ; l'emplacement des connexions de Commander One est inconnu |

Les mots de passe importés sont chiffrés avec le trousseau du système, comme ceux que vous saisissez. Le résumé explique pourquoi un serveur arrive sans son mot de passe.

---

## 📁 Explorateur de fichiers

Dossiers d'abord, icônes colorées selon le type de fichier, colonnes redimensionnables, sélection multiple (⌘/Ctrl-clic, Maj-clic) et un menu clic droit : *Télécharger sous…, Copier, Couper, Coller, Dupliquer, Déplacer vers…, Copier le nom, Copier le chemin complet, Copier l'URL, Éditer avec…, Compresser, Désarchiver, Renommer, Supprimer, Propriétés, Nouveau dossier, Nouveau fichier*.

<img src="docs/screenshots/explorer.png" alt="Explorateur de fichiers" width="100%">

**Chemin cliquable** : cliquez sur un dossier du chemin pour y aller ; cliquez sur le dossier courant (ou ⌘/Ctrl-L) pour saisir un chemin. **Renommez** en cliquant à nouveau sur le nom du fichier sélectionné (le nom est sélectionné sans son extension), avec F2 ou depuis le menu clic droit.

**Copier, couper, coller** (⌘C / ⌘X / ⌘V, Ctrl sous Windows et Linux) entre dossiers, volets et serveurs ; ⌘D duplique, *Déplacer vers…* demande une destination. Glissez sur un dossier pour déplacer, ou d'un volet à l'autre pour copier directement entre deux serveurs.

**Filtre par nom** : un filtre discret (`*.log, node_modules`) masque ce qui ne vous sert pas, fichiers cachés compris. **Propriétés** (⌘I) donne la taille d'un dossier.

**Chemins enregistrés** : le bouton 🔖 dans la barre de chemin déroule vos dossiers favoris (par serveur ou pour tous) — un clic et l'explorateur s'y rend. Gérez-les depuis le bouton 🔖 de la barre d'outils de droite.

**Recherchez sur le serveur** (🔍 ou ⌘/Ctrl-F) : tapez quelques lettres, obtenez des suggestions en direct — dans le dossier courant ou sur tout le serveur — et allez directement dans le dossier parent du fichier, déjà sélectionné.

<img src="docs/screenshots/search.png" alt="Recherche distante avec autocomplétion" width="100%">

**Désarchivez sur place** : clic droit sur un `.zip`, `.tar.gz`, `.tgz`, `.tar.bz2`, `.tar.xz`, `.7z`, `.rar`, `.gz`… puis *Désarchiver ici* ou *Désarchiver dans « nom/ »* — l'opération s'exécute sur le serveur, rien n'est téléchargé. **Créez des archives** de la même façon : sélectionnez un ou plusieurs éléments, puis *Compresser → .tar.gz* ou *.zip* (serveurs SSH). L'archive est créée à côté de la sélection et n'écrase jamais un fichier existant.

**Vue scindée** : le bouton ⧉ de la barre de l'explorateur le scinde en **deux explorateurs indépendants** (chemin, historique, sélection, tri et recherche propres) pour comparer des dossiers ou travailler à deux endroits en même temps. Glissez des fichiers d'un côté à l'autre pour les copier, même entre dossiers distants. Recliquez sur ⧉ pour fusionner.

<img src="docs/screenshots/split.png" alt="Vue scindée avec deux explorateurs" width="100%">

**Glisser-déposer** : déposez des fichiers du bureau pour les envoyer (dossiers compris), ou glissez des fichiers de Cyberdog vers votre bureau pour les télécharger.

**Tout est redimensionnable** : tirez le bord de la liste des serveurs, du panneau de droite, du terminal ou la séparation entre les deux explorateurs. Les tailles sont mémorisées.

### Gestionnaire de transferts et navigation distante

Le pied de l’explorateur affiche l’envoi ou le téléchargement en cours. Cliquez dessus pour ouvrir la **file de transferts** : jusqu’à 10 transferts simultanés (*Paramètres → Général*), pause et reprise, priorités, réorganisation, nouvel essai des transferts échoués, et onglets *File / Échecs / Terminés* avec progression, débit, temps restant, heures de début et de fin et durée. Un téléchargement peut être ajouté à la file sans démarrer. Les dossiers incluent leurs fichiers imbriqués, et un transfert interrompu peut être **repris**.

Quand un fichier **existe déjà** à destination, Cyberdog demande : écraser, écraser si plus récent, écraser si la taille diffère, reprendre, garder les deux ou ignorer, avec *faire de même pour les fichiers suivants*.

Les téléchargements terminés, dans la file et dans la notification *Téléchargé*, ont un bouton **Afficher dans le Finder / l’Explorateur** qui montre le fichier sur votre ordinateur.

Le champ de chemin reconnaît `~` et `~/…` comme le dossier personnel de l’utilisateur connecté. Saisir le chemin d’un fichier ouvre son dossier parent et sélectionne le fichier. Les chemins enregistrés sont disponibles dès le démarrage, y compris dans le menu du champ de chemin.

### Synchronisation de dossiers

Associez un dossier de votre ordinateur à un dossier du serveur, comme le *Garder le répertoire distant à jour* de WinSCP. Clic droit dans l’explorateur (sur le fond ou sur un dossier) > **Synchroniser avec un dossier local…**, choisissez le dossier local, puis :

- **Comparer et synchroniser** : Cyberdog parcourt les deux côtés et montre ce qui changerait — fichiers **ajoutés**, **modifiés**, **supprimés** et **conflits** (un fichier modifié sur le serveur depuis la dernière synchro, ou plus récent là-bas) — avec une case par fichier et par groupe. Seul ce que vous cochez est envoyé.
- **Garder le serveur à jour** : après cette première vérification, chaque fichier enregistré, créé ou supprimé en local est envoyé tout seul, quelques centaines de millisecondes plus tard, par la file de transferts (pause, reprise, nouvel essai). La surveillance reprend quand vous ouvrez le serveur, et à la sortie de veille.

La suppression côté serveur est désactivée par défaut. Un fichier présent seulement sur le serveur et jamais synchronisé n’est jamais supprimé sans que vous le cochiez, les suppressions trouvées après un redémarrage attendent votre validation, et un grand nombre de suppressions (dossier vidé ou démonté) n’est jamais appliqué tout seul. `.git`, `node_modules`, `.DS_Store`, `*.swp`… sont exclus par défaut ; la liste est modifiable. En SFTP, la date locale est conservée sur le serveur : la comparaison suivante voit les fichiers inchangés comme identiques.

Le bouton **Synchro** de la barre de droite liste les dossiers synchronisés du serveur avec leur état (surveillé, envoi en cours, dernière synchro, suppressions en attente) et les actions Comparer, Surveiller / Pause, Modifier et Supprimer. Un badge dans la barre de chemin signale que le dossier parcouru est synchronisé. Avec le **volet local** ouvert à côté du serveur, un bouton compare les deux dossiers affichés.

La synchronisation va de l’ordinateur vers le serveur ; elle fonctionne avec tous les protocoles (SFTP, FTP, S3, Azure, WebDAV…).

### Permissions et propriétaire

Dans le menu clic droit d’un fichier ou dossier, **Modifier les permissions…** affiche le propriétaire actuel et permet de choisir un autre compte du serveur. Le mode octal (`0644`, `0755`…) est synchronisé avec les cases **Lecture / Écriture / Exécution** pour le propriétaire, le groupe et les autres. Les bits spéciaux `setuid`, `setgid` et `sticky` sont aussi disponibles.

Le groupe du fichier est conservé. Les modifications utilisent les droits du compte SSH ; un changement de propriétaire refusé ou une modification partiellement appliquée est signalé.

### Raccourcis clavier

| | macOS | Windows / Linux |
|---|---|---|
| Actualiser | ⌘R ou F5 | Ctrl+R ou F5 |
| Déplacer / étendre la sélection | ↑ ↓, ⇧↑ ⇧↓ | ↑ ↓, Maj+↑ Maj+↓ |
| Ouvrir, dossier parent, précédent | Entrée, ⌘↑, ⌘[ | Entrée, Ctrl+↑, Ctrl+[ |
| Tout sélectionner, renommer, supprimer | ⌘A, F2, ⌘⌫ | Ctrl+A, F2, Suppr |
| Copier, couper, coller, dupliquer | ⌘C, ⌘X, ⌘V, ⌘D | Ctrl+C, Ctrl+X, Ctrl+V, Ctrl+D |
| Nouveau dossier, nouveau fichier | ⇧⌘N, ⌥⌘N | Ctrl+Maj+N, Ctrl+Alt+N |
| Modifier le chemin, copier le chemin, propriétés | ⌘L, ⇧⌘C, ⌘I | Ctrl+L, Ctrl+Maj+C, Ctrl+I |
| Rechercher sur le serveur | ⌘F | Ctrl+F |
| Onglets | ⌘1…9, Ctrl+Tab, ⌘W | Ctrl+1…9, Ctrl+Tab, Ctrl+W |
| Afficher / masquer le terminal | Ctrl+` | Ctrl+` |
| Tous les raccourcis | ⌘/ | Ctrl+/ |

Tab passe d'un volet à l'autre, et taper le début d'un nom le sélectionne. Dans le terminal, les touches Ctrl restent au shell.

---

## 📇 Vos serveurs

Cliquez sur un serveur (ou appuyez sur Entrée lorsqu’il a le focus) pour l’ouvrir. Un Cyberdog animé et le texte « Ouverture… » apparaissent au centre du panneau principal pendant la connexion.

Ajoutez un serveur avec un nom, un hôte, un login et un mot de passe (ou utilisez votre agent / clé SSH). Réorganisez-les par glisser-déposer, triez de A à Z et **importez vos serveurs depuis les logiciels que vous utilisez déjà** en un clic. La page d'accueil vous guide parmi les options.

Gardez une longue liste lisible : **groupes** repliables (l'état est mémorisé d'un lancement à l'autre), **favoris** (★ sur un serveur ou un groupe entier : ils remontent en tête sous un séparateur *Favoris*), **recherche en direct** (🔍) qui filtre serveurs et groupes pendant la frappe, et **Dupliquer** dans le menu clic droit pour créer un serveur pré-rempli à partir d'un autre. Glissez un serveur sur un groupe pour l'y ranger.

<img src="docs/screenshots/groups.png" alt="Liste des serveurs organisée en groupes et favoris" width="100%">

La fiche d'un serveur a une page par sujet : **Connexion** (type, hôte, identifiant, mot de passe ou clé), **Comportement**, **Bastion** et **Options**. Un récapitulatif à droite résume le serveur, et **Tester la connexion** le vérifie avant d'enregistrer, étape par étape.

<img src="docs/screenshots/server-editor.png" alt="Fiche serveur, page Comportement : ouvrir le terminal automatiquement et lancer Disk report à la connexion, avec le récapitulatif et le bouton Tester la connexion" width="100%">

Le menu clic droit permet aussi de dupliquer un serveur : les champs sont préremplis, sans créer de connexion ni recopier son identifiant.

<img src="docs/screenshots/server-menu.png" alt="Menu d'un serveur avec l'action Dupliquer" width="100%">

---

## 📝 Éditeur intégré

Double-cliquez sur un fichier (ou Entrée) pour l'ouvrir dans un éditeur intégré à Cyberdog, celui de VS Code (Monaco) : coloration syntaxique pour environ 80 langages, rechercher et remplacer, curseurs multiples et raccourcis de VS Code. Plusieurs fichiers s'ouvrent en onglets, côte à côte si vous voulez, avec boutons minimap et retour à la ligne. ⌘S / Ctrl+S enregistre sur le serveur, ⌘W / Ctrl+W ferme.

<img src="docs/screenshots/editor.png" alt="Éditeur intégré : server.js ouvert à côté de l'explorateur, avec des onglets docker-compose.yml et nginx.conf" width="100%">

<img src="docs/screenshots/editor-split.png" alt="Éditeur intégré scindé côte à côte : server.js et nginx.conf" width="100%">

Les fichiers gardent leur encodage (UTF-8 avec ou sans BOM, UTF-16, Windows-1252) et leurs fins de ligne. Un fichier modifié sur le serveur entre-temps n'est jamais écrasé sans vous demander. Les fichiers binaires et ceux de plus de 10 Mo s'ouvrent plutôt dans votre application habituelle.

**Tester et recharger, depuis l’éditeur** : pour un fichier de configuration connu — nginx, Apache, `sshd_config`, HAProxy, Caddy, unités systemd, Docker Compose et sudoers — une barre sous les onglets affiche le service et son état, avec **Tester** (`nginx -t`, `apachectl configtest`, `sshd -t`, `haproxy -c`, `caddy validate`, `systemd-analyze verify`, `docker compose config`, `visudo -c`), **Recharger**, **Redémarrer** et **Enregistrer et appliquer** : enregistrement, test, puis rechargement seulement si le test réussit. Les erreurs sont soulignées à leur ligne, un clic y mène, et **Restaurer la version précédente** remet ce qui était sur le serveur avant votre dernier enregistrement. `sudo` est géré comme pour les services ; `sshd` est seulement rechargé, jamais redémarré, pour garder les sessions ouvertes.

**Éditer avec…** télécharge le fichier, l'ouvre dans VS Code, Cursor, Sublime Text, Notepad++, TextEdit… (ce qui est installé) et **le renvoie sur le serveur à chaque enregistrement**.

<img src="docs/screenshots/menu.png" alt="Menu contextuel avec le sous-menu Éditer avec" width="100%">

---

## 💻 Le terminal, là où vous travaillez

Le terminal s'ouvre sous l'explorateur, démarre dans le dossier courant et reste ouvert quand vous changez de panneau. Un splitter permet de le redimensionner.

**À l'ouverture d'un serveur**, Cyberdog peut faire la routine à votre place : **ouvrir le terminal automatiquement**, lancer une action rapide **à la connexion** (son résultat s'affiche dans la vue Actions rapides) et taper le script d'une action **dans chaque nouveau terminal**, par exemple pour changer de dossier ou charger un environnement. Réglez-le pour tous les serveurs dans *Paramètres → Serveurs*, ou pour un seul dans la page **Comportement** de sa fiche.

---

## ⚡ Actions rapides

Enregistrez vos scripts bash du quotidien (redémarrer une stack, nettoyer les logs, rapport disque…) à côté de vos serveurs. Lancez-en un sur le serveur courant, ou sur **tous les serveurs ouverts en même temps**, et lisez chaque sortie dans le panneau. Exportez vos actions dans un zip pour les partager avec votre équipe.

<img src="docs/screenshots/actions.png" alt="Actions rapides" width="100%">

**Commandes Cyberdog.** Une ligne affichée par une action pilote l'application une fois le script terminé : `cyberdog:download /chemin` télécharge un fichier sur cet ordinateur, `cyberdog:open /chemin` ouvre un fichier dans l'éditeur ou un dossier dans l'explorateur, `cyberdog:terminal [/chemin]` ouvre le terminal, `cyberdog:refresh` actualise l'explorateur, `cyberdog:notify texte` affiche un message, `cyberdog:url https://…` ouvre un lien.

**Actions qui demandent.** Affichez un formulaire et arrêtez le script ; Cyberdog l'affiche, puis relance le script avec chaque réponse dans sa variable :

```bash
if [ -z "$FILE" ]; then
  echo "cyberdog:title Télécharger un log"
  echo "cyberdog:select FILE|Application"
  echo "cyberdog:option FILE|/app/log/wildfly-ideophm/debug.log|ideophm"
  echo "cyberdog:option FILE|/app/log/wildfly-ideolink/debug.log|ideolink"
  exit 0
fi
echo "cyberdog:download $FILE"
```

`cyberdog:input VAR|Libellé|défaut` demande un texte et `cyberdog:buttons VAR|Question|Oui=yes|Non=no` affiche des boutons. Une action peut être réservée à un serveur, et un clic droit sur un serveur liste ses actions pour les lancer directement. Une action peut aussi se lancer toute seule à l'ouverture d'un serveur ou d'un terminal (voir [Le terminal](#-le-terminal-là-où-vous-travaillez)).

---

## 📈 Outils serveur

Tout ce qui suit se trouve dans la barre de droite d'un serveur SSH, à côté de l'explorateur, et passe aussi par un bastion.

### Tableau de bord de santé

Cliquez sur le bouton 📈 de la barre d'outils de droite (terminal, santé, services, logs, Docker et actions rapides s'y trouvent). Toutes les 10 secondes :

- Statut **en ligne / hors ligne** et heure de la dernière vérification
- **CPU, mémoire, swap et charge système**
- **Espace disque par volume** avec avertissement à 80 % et alerte critique à 90 %
- **Uptime, latence SSH et temps de connexion**, avec l'historique des dernières vérifications

<img src="docs/screenshots/dashboard.png" alt="Tableau de bord de santé" width="100%">

### Process Explorer

La vue **Process Explorer** à droite affiche les processus Linux via SSH, sans agent. Actualisation toutes les 5 secondes, recherche et regroupements par programme, arbre parent/enfants, utilisateur, service systemd ou conteneur. Les tendances CPU/mémoire reposent sur les mesures observées, jusqu’à 5 minutes, avec alertes de pics CPU, croissance mémoire, zombies et attentes d’E/S.

Les détails à la demande présentent les ports écoutés, le dossier et la commande. Un diagnostic local aide à comprendre le programme. Le menu contextuel donne accès aux logs, au terminal SSH et aux arrêts **SIGTERM / SIGKILL**, avec confirmation. Les données disponibles dépendent des permissions ; Linux `/proc` et `procps` sont requis, `ss` sert aux ports et le journal systemd aux logs.

Les panneaux de droite sont redimensionnables avec une largeur minimale de **290 px**, mémorisée pour les prochains lancements.

### Services

Le bouton ⚙️ liste vos services `systemctl` avec leur état, une recherche et des filtres (actifs / en échec / arrêtés). Démarrez un service arrêté, redémarrez ou arrêtez un service actif — `sudo` est géré pour vous si vous n'êtes pas root — ou ouvrez ses logs en un clic.

<img src="docs/screenshots/services.png" alt="Services systemd" width="100%">

### Tâches planifiées

Le bouton 🕒 réunit votre **crontab**, les crontabs système (`/etc/crontab`, `/etc/cron.d`, `/etc/cron.daily`…) et les **timers systemd**, triés par prochaine exécution, timers en échec en tête. Chaque planification est traduite en clair (*Du lundi au vendredi à 09:00*) avec ses prochaines exécutions à l’heure du serveur. Ajoutez, modifiez, désactivez ou supprimez les tâches de votre crontab avec un aperçu en direct et des préréglages ; **lancez maintenant** n’importe quelle tâche (comme cron : depuis votre dossier personnel, avec les variables de la crontab) et lisez sa sortie ; démarrez, activez ou désactivez un timer et suivez le journal de son service. Les crontabs système sont en lecture seule.

### Logs en direct

Le bouton 📜 suit vos logs en temps réel : le **journal système** (`journalctl -f`), **une unité**, les logs **Nginx** (erreurs/accès), `syslog`, `auth.log` ou **n'importe quel fichier**. Filtrez par texte et par niveau, repérez les erreurs et avertissements **en surbrillance** (avec compteurs), mettez en pause en remontant, et gardez vos **recherches favorites** à un clic.

<img src="docs/screenshots/logs.png" alt="Logs système en direct avec erreurs en surbrillance" width="100%">

### Docker et Kubernetes

Le bouton 📦 liste vos conteneurs avec leur **utilisation CPU / RAM en direct**, permet de les **démarrer, arrêter et redémarrer**, de **suivre leurs logs en direct** et d'**inspecter** conteneurs et images (ports, volumes, variables, couches…). Idéal si vos serveurs hébergent des applications conteneurisées.

<img src="docs/screenshots/docker.png" alt="Conteneurs Docker" width="100%">
<img src="docs/screenshots/docker-logs.png" alt="Logs d'un conteneur en direct" width="100%">

**Kubernetes**, dans son propre panneau (juste sous Docker dans la barre) : parcourez le cluster avec le `kubectl` du serveur (ou `k3s kubectl`, `microk8s kubectl`), via SSH, sans rien installer. Choisissez le contexte et le namespace, puis les **pods** (statut comme `kubectl get` : *CrashLoopBackOff*, *Init:1/2*, redémarrages et raison du dernier arrêt, CPU/RAM si metrics-server est présent), les **workloads** (deployments, statefulsets, daemonsets et leurs réplicas prêts), les **services**, les **ingress**, les **nœuds** et les **événements**. Un clic sur un pod affiche ses logs en direct (conteneur par conteneur) ; ouvrez-y un **shell** dans le terminal du bas, **décrivez** ou lisez le **YAML** de n'importe quel objet, supprimez un pod pour qu'il soit recréé, **redémarrez** (progressivement) ou **mettez à l'échelle** un workload. Un kubeconfig lisible seulement par root (k3s, microk8s) passe tout seul par `sudo`, comme pour Docker.

### Bases de données

Le bouton base de données de la barre de droite : PostgreSQL, MySQL / MariaDB et Redis sont trouvés tout seuls, installés en service ou dans des conteneurs Docker, et ouverts avec les clients du serveur (`psql`, `mysql`, `redis-cli`) via SSH : aucun port à ouvrir, rien à installer. Le plus souvent sans mot de passe : `sudo -u postgres` (authentification peer), le root de MariaDB par son socket, l'utilisateur et le mot de passe avec lesquels un conteneur a été lancé. Des identifiants peuvent aussi être saisis par base (gardés chiffrés). Chaque base offre un **aperçu** (version, durée de marche, connexions, taille, lectures en cache), un **navigateur de données en lecture seule** (bases, tables avec taille et lignes, 100 lignes par page, structure et index ; clés Redis avec type, TTL et valeur), un **éditeur SQL** (lecture seule par défaut, imposée aussi par le serveur ; l'écriture se demande et se confirme), les **sessions** et leur requête en cours (l'annuler, terminer la session), les **utilisateurs et leurs droits**, le **journal** du serveur et les **sauvegardes** (`pg_dump`, `mysqldump`, RDB de Redis, compressées dans `~/cyberdog-backups` sur le serveur, puis téléchargées en un clic).

### Certificats SSL et clés SSH

La barre tout à droite peut être **dépliée ou repliée** pour afficher les titres des vues ; ce choix est mémorisé.

**Certificats SSL** recherche via SSH les certificats PEM/DER dans les dossiers Let’s Encrypt, nginx, Apache et `/etc/pki/tls/certs`, ou dans un dossier absolu de votre choix. OpenSSL doit être disponible sur le serveur. La vue affiche les domaines, l’émetteur, les fichiers, l’empreinte SHA-256 et les dates de validité. Les doublons sont regroupés par empreinte. Une recherche limitée est signalée pour permettre de cibler un dossier plus précis.

Les alertes sont réglables à **7, 14, 30, 60 ou 90 jours** avant échéance, avec un état distinct pour les certificats expirés ou pas encore valides. L’analyse se renouvelle chaque minute lorsque la vue est ouverte ; les alertes du dernier résultat apparaissent aussi dans le tableau de santé. Il n’y a pas de surveillance lorsque l’app est fermée. La case **Utiliser sudo** permet d’accéder aux dossiers protégés selon les droits du compte connecté.

Le bouton **Renouveler avec Certbot** est disponible pour les certificats gérés dans `/etc/letsencrypt/live` lorsque Certbot est installé. Il utilise la configuration et les hooks existants, sans forcer un renouvellement avant l’échéance prévue par Certbot. Le résultat de la commande est affiché, puis les dates sont actualisées. Voir la [documentation Certbot](https://eff-certbot.readthedocs.io/en/stable/using.html#renewing-certificates).

**Gestionnaire de clés SSH** génère localement des clés **Ed25519** ou **RSA 4096**, avec phrase secrète facultative, dans `~/.ssh/cyberdog`. Il permet aussi d’importer un fichier `.pub` existant, d’afficher ou copier la clé publique et son empreinte SHA-256, et de retrouver le fichier local. Les clés privées ne sont jamais transmises au serveur.

**Installer sur ce serveur** ajoute la clé publique au `~/.ssh/authorized_keys` du compte SSH connecté, sans supprimer les clés existantes ni ajouter de doublon. **Utiliser pour ce serveur** choisit la clé privée locale pour les prochaines connexions, sans couper la connexion actuelle. Si une phrase secrète est nécessaire, elle est demandée et conservée uniquement en mémoire jusqu’à la fermeture de l’app.

Le gestionnaire de clés SSH liste aussi les clés publiques autorisées sur le serveur courant dans `~/.ssh/authorized_keys`, avec leurs empreintes SHA-256. Elles sont séparées des clés gérées localement. La lecture dépend des permissions du fichier distant ; aucune clé privée n’est lue sur le serveur.

### Une barre de droite à votre main

Le bouton ⚙️ en bas de la barre de droite la passe en **mode configuration** : glissez les vues pour les mettre dans votre ordre (les autres s'écartent), cliquez sur une vue pour la masquer ou l'afficher, **Réinitialiser** revient à l'ordre d'origine. La disposition est la même pour tous les serveurs et gardée d'un lancement à l'autre.

---

## 🔧 Paramètres

Le bouton **Paramètres** à côté de la langue — ou **Cyberdog → Paramètres…** sur macOS — regroupe la langue, le thème, l'éditeur par défaut et les mises à jour, avec une page par sujet (Général, Serveurs, Actions rapides, Explorateur, Transferts, Éditeur…). Vous pouvez aussi choisir un dossier de configuration externe pour partager serveurs, groupes, actions rapides, chemins enregistrés et recherches favorites, tout en gardant les préférences personnelles sur chaque poste.

La taille, la position et l’état maximisé de la fenêtre sont restaurés au lancement suivant. Si un écran est débranché, la fenêtre revient sur un écran disponible.

La case facultative **Rouvrir les connexions au démarrage** restaure les onglets serveurs et terminaux laissés ouverts à la fermeture. Elle est décochée par défaut. Seules les références aux serveurs et la présence d’un terminal sont enregistrées ; aucune commande n’est rejouée.

Un double-clic sur un fichier l'ouvre dans l'éditeur intégré. Les fichiers binaires et ceux de plus de 10 Mo s'ouvrent dans l'éditeur externe choisi dans *Paramètres → Éditeur*, et chaque enregistrement les renvoie sur le serveur. *Paramètres → Général* fixe aussi le nombre de transferts simultanés (jusqu'à 10).

### Thèmes et langues

Système, Clair, Lavande, Sable, Menthe, Sombre, Nébuleuse, Minuit, Dracula, Forêt et Coucher de soleil — le terminal et l'éditeur suivent. L'interface existe en **14 langues** : English, Français, Deutsch, Italiano, Español, Português, 中文, العربية (de droite à gauche), हिन्दी, Русский, 日本語, 한국어, Türkçe et Bahasa Indonesia.

<table>
  <tr>
    <td><img src="docs/screenshots/theme-dracula.png" alt="Thème Dracula"></td>
    <td><img src="docs/screenshots/theme-forest.png" alt="Thème Forêt"></td>
    <td><img src="docs/screenshots/theme-sunset.png" alt="Thème Coucher de soleil"></td>
  </tr>
</table>

### Exporter et importer la configuration

Le bouton **Exporter la configuration** ouvre une sélection par catégories : groupes (s’il y en a), serveurs, actions rapides et chemins enregistrés. Toutes les catégories sont cochées et repliées au départ. Dépliez-les pour sélectionner chaque élément ; la case de la catégorie permet de tout cocher ou décocher.

Le ZIP contient un `manifest.json` et les dossiers `groups/`, `servers/`, `actions/` et `paths/`, avec un JSON par élément sélectionné. Les mots de passe, empreintes d’hôte et fichiers de clés privées sont exclus. Les scripts sont exportés tels quels.

**Importer → Configuration ZIP** restaure les catégories en une opération et accepte aussi les anciens ZIP de serveurs ou d’actions. L’import fusionne sans écraser les identifiants de connexion existants. Les associations des chemins sont rétablies même si les identifiants internes des serveurs diffèrent. Pour exporter uniquement des chemins propres à un serveur, celui-ci doit déjà exister dans la configuration de destination ; les chemins sans serveur correspondant sont ignorés et comptés dans le résultat.

Les chemins enregistrés sont conservés dans le dossier de données utilisateur, indépendant de la version de l’app. Les écritures sont atomiques et une copie `paths.json.bak` permet de récupérer le dernier état valide si le fichier principal devient illisible. Un dossier externe indisponible reste configuré et déclenche un message, sans basculer silencieusement vers un autre dossier.

---

## 👥 Équipes, partage et coffres de secrets

Cyberdog fonctionne sans compte. Un compte facultatif et gratuit ajoute les équipes :

- **Connexion** dans *Paramètres → Connexion* avec votre adresse e-mail ; un code envoyé par e-mail la vérifie. Vous pouvez supprimer votre compte depuis la même page.
- **Espace personnel et équipes**, avec des rôles (propriétaire, administrateur, membre) et des droits lecture seule ou modification par membre sur la configuration partagée.
- **Liens d'invitation**, valables 7 jours, pour une ou plusieurs utilisations, révocables.
- **Serveurs, groupes, actions rapides et chemins enregistrés partagés**, dans *Local*, *Mon espace* ou une équipe que vous pouvez modifier.
- **Historique des serveurs :** qui a modifié quoi et quand, et restauration d'une version précédente.
- Les mots de passe et clés SSH restent sur votre ordinateur, sauf si vous choisissez de les synchroniser pour un serveur partagé : ils sont alors chiffrés côté serveur.

<img src="docs/screenshots/teams.png" alt="Paramètres : membres d'une équipe avec rôles et permissions sur la configuration partagée" width="100%">

### Éléments partagés et historique

Les formulaires des groupes, actions rapides et chemins enregistrés proposent **Local**, **Mon espace** et les **équipes** disposant du droit de modification. Les groupes restent propres à leur espace ; les chemins et actions personnels sont disponibles sur vos serveurs, ceux d’une équipe sur les serveurs de cette équipe. Un script partagé est affiché intégralement avant exécution et vérifié à nouveau côté serveur avant lancement. Évitez de placer des secrets dans ces scripts partagés.

Les droits lecture seule/modification des membres couvrent les serveurs et ces éléments partagés. Le catalogue est chargé au démarrage et après vos modifications ; les changements des autres membres apparaissent au prochain lancement.

Le menu contextuel d’un serveur partagé propose **Historique des serveurs**. Paramètres → Connexion donne également accès à l’historique de Mon espace et de chaque équipe, y compris aux serveurs supprimés. Chaque version indique la date, l’adresse email et l’identifiant du compte de l’auteur. Une restauration crée une nouvelle version et nécessite le droit de modification. Seuls le nom, l’hôte, le port, l’utilisateur SSH et le groupe sont historisés : aucun mot de passe ou clé SSH. Les anciennes configurations locales ne sont pas historisées. L’auteur est le compte qui a fait la modification.

### Coffres de secrets

<img src="docs/screenshots/vaults.png" alt="Choix d'un coffre de secrets : 1Password, Bitwarden, HashiCorp Vault, AWS, Azure, TeamPass et d'autres" width="100%">

L’onglet **Paramètres → Coffres de secrets** permet d’intégrer **1Password**, **Bitwarden/Vaultwarden**, **HashiCorp Vault KV v2**, **AWS Secrets Manager**, **Azure Key Vault**, **TeamPass 3.2**, **Keeper Secrets Manager/PAM**, **ManageEngine Password Manager Pro Enterprise**, **Devolutions Server** et **Remote Desktop Manager sous Windows** directement à la liste des serveurs. Les raccourcis et paramètres restent locaux, exclus des exports et de Supabase. Les mots de passe et clés SSH sont lus à la connexion ; un verrouillage ferme les connexions du coffre.

Voir le [guide de configuration et les fournisseurs étudiés](./docs/secret-vaults.md) pour les prérequis CLI, sessions, droits Vault et champs personnalisés.

---

## 🏰 Bastions (rebonds SSH)
Atteignez les serveurs visibles uniquement depuis un bastion, sans ouvrir d'abord un terminal sur le bastion. Dans la section **Bastion** de la fiche d'un serveur, choisissez le bastion parmi vos serveurs dans **Accès réseau** (sinon il reste *Direct*).

<img src="docs/screenshots/bastion.png" alt="Fiche serveur avec Via un bastion : ce poste, bastion, cible" width="100%">

- **Principe :** Cyberdog se connecte au bastion en SSH, ouvre un canal vers le port SSH de la cible, puis démarre une **seconde session SSH depuis votre poste** à travers ce canal. La session finale reste chiffrée de bout en bout : le bastion voit où vous vous connectez, pas ce que vous faites, et ne reçoit jamais la clé privée de la cible. Rien à installer sur le bastion, dont le serveur SSH doit autoriser la redirection TCP.
- **Réutilisable :** un bastion est une fiche serveur ordinaire, avec ses propres identifiants, utilisée par autant de serveurs que vous voulez. Un bastion peut lui-même passer par un autre bastion, jusqu'à 4 rebonds. Le bastion et la cible doivent se trouver dans le même espace (local, personnel ou la même équipe).
- **Testez le trajet avant d'enregistrer :** configuration, connexion SSH au bastion, canal vers la cible, authentification de la cible et vérification SFTP. Le test n'enregistre rien et ferme ses connexions temporaires.
- **Empreintes :** les clés d'hôte du bastion et de la cible sont présentées pour vérification la première fois, une empreinte modifiée bloque la connexion, et la confiance peut être réinitialisée depuis la fiche du serveur.
- **Authentification interactive :** phrases secrètes, invites keyboard-interactive ou MFA apparaissent à la connexion.
- **Même trajet partout :** fichiers, terminal, tableau de santé, services, logs et Docker l'utilisent.

<img src="docs/screenshots/bastion-test.png" alt="Test du trajet : connexion au bastion, canal vers la cible, authentification de la cible et SFTP vérifiés" width="100%">

---

## 📦 Installation

Téléchargez le dernier installeur depuis la **[page des Releases](https://github.com/pickywawa/cyberdog/releases/latest)**.

Cyberdog affiche sa version près du logo et signale les nouvelles versions avec un badge animé **Nouveau** : cliquez dessus pour installer la mise à jour et relancer l'app. Avec **Installer les mises à jour automatiquement** (Paramètres › Mises à jour), Cyberdog télécharge les nouvelles versions en arrière-plan et les installe à la prochaine fermeture. Cela fonctionne avec l'installeur Windows, l'app macOS (dans un dossier où vous pouvez écrire, comme Applications) et l'AppImage. Le paquet .deb s'installe au clic, après la demande du mot de passe administrateur. Les autres copies (Windows portable, app macOS non remplaçable, autres paquets Linux) téléchargent le paquet de la release : sur macOS, Cyberdog propose d'ouvrir le DMG puis de quitter pour vous laisser glisser la mise à jour dans Applications.

Les recherches et téléchargements de mises à jour utilisent le réseau natif d’Electron pour respecter le proxy système, y compris les configurations d’entreprise PAC/WPAD.

### macOS (Apple Silicon et Intel)

Avec [Homebrew](https://github.com/pickywawa/homebrew-cyberdog) : `brew install --cask pickywawa/cyberdog/cyberdog`

Ou à la main :

1. Téléchargez `Cyberdog-<version>-mac-arm64.dmg` (Apple Silicon : M1/M2/M3/M4) ou `Cyberdog-<version>-mac-x64.dmg` (Intel).
2. Ouvrez le `.dmg` et glissez **Cyberdog** dans **Applications**.
3. Depuis la 1.10.1, l'app est signée avec un certificat Apple Developer ID et **notarisée** : elle s'ouvre comme n'importe quelle app Mac. Les versions antérieures à la 1.10.1 ne sont pas notarisées et macOS peut les bloquer : faites **clic droit → Ouvrir → Ouvrir**, ou exécutez une fois :
   ```sh
   xattr -dr com.apple.quarantine /Applications/Cyberdog.app
   ```

### Windows (10 / 11, 64 bits)

- **Installeur** : `Cyberdog-Setup-<version>-x64.exe` — choix du dossier d'installation, raccourcis menu Démarrer et bureau.
- **Portable** : `Cyberdog-<version>-portable-x64.exe` — sans installation, à lancer depuis n'importe où (clé USB, dossier partagé…).

> Au premier lancement, Windows SmartScreen peut signaler un éditeur inconnu (l'app n'est pas encore signée) : cliquez sur **Informations complémentaires → Exécuter quand même**.

Chaque release contient aussi un fichier `SHA256SUMS.txt` pour vérifier votre téléchargement.

### Linux (x64)

- **AppImage :** `Cyberdog-<version>-linux-x86_64.AppImage`. Rendez-le exécutable (`chmod +x`) puis lancez-le.
- **Debian / Ubuntu :** `Cyberdog-<version>-linux-amd64.deb`, à installer avec `sudo apt install ./Cyberdog-<version>-linux-amd64.deb`.

---

## 🔒 Sécurité et vie privée

Cyberdog est open source (MIT) : tout le code qui touche à vos serveurs et à vos mots de passe est dans ce dépôt.

**Mots de passe et clés**
- Les mots de passe enregistrés sont **chiffrés par le trousseau de votre système** (Trousseau macOS, DPAPI Windows, service de secrets Linux). Si le trousseau n'est pas disponible, Cyberdog refuse d'enregistrer le mot de passe plutôt que de le stocker en clair.
- Un mot de passe n'est déchiffré en mémoire qu'au moment de la connexion, transmis à la bibliothèque SSH ([ssh2](https://github.com/mscdex/ssh2)), et les champs d'authentification sont vidés une fois la connexion établie.
- Les exports ne contiennent ni mots de passe ni empreintes d'hôte.
- Les mots de passe `sudo` transitent par le canal SSH chiffré, sur stdin, jamais en ligne de commande.

**Connexions**
- L'application se connecte **directement** de votre ordinateur à vos serveurs. Rien ne passe par un relais Cyberdog.
- Les **clés d'hôte** sont mémorisées à la première connexion (trust on first use, comme le `known_hosts` d'OpenSSH) ; une clé modifiée bloque la connexion tant que vous ne l'acceptez pas.

**Aucune télémétrie.** Pas d'analytics, pas de rapport de plantage, pas de suivi. L'application contacte uniquement :

| Destination | Quand |
|---|---|
| GitHub (`api.github.com`) | Recherche et téléchargement des mises à jour |
| Vos serveurs | Quand vous vous connectez |
| Les services que vous ajoutez (S3, Azure, Google Drive, Dropbox, OneDrive, coffres de secrets…) | Quand vous les utilisez |
| Supabase (compte Cyberdog) | Seulement si vous vous connectez à un compte |

**Compte facultatif et partage en équipe.** Un compte gratuit permet de partager serveurs, groupes, actions et chemins avec une équipe. Les serveurs partagés contiennent le nom, l'hôte, le port, l'utilisateur et le groupe. Le mot de passe ou la clé n'est partagé que si *Conserver le secret synchronisé* reste cochée (c'est le cas par défaut, décochez-la pour le garder sur votre ordinateur) ; il est alors chiffré en AES-GCM côté serveur et accessible aux membres autorisés de l'équipe. Les serveurs locaux et les secrets lus dans les coffres ne sont jamais envoyés.

**Comparé aux autres clients (réglages par défaut)**

| | Mots de passe enregistrés |
|---|---|
| **Cyberdog** | Chiffrés par le trousseau du système, toujours |
| FileZilla | En clair (base64) dans `sitemanager.xml`, sauf mot de passe principal |
| WinSCP | Masqués (obfusqués), sauf mot de passe principal |
| MobaXterm | Masqués (obfusqués), sauf mot de passe principal |

**Vérifiez par vous-même.** Ne nous croyez pas sur parole : lisez le code, ou observez le trafic de l'application avec [Little Snitch](https://www.obdev.at/products/littlesnitch/) (macOS) ou Wireshark.

La configuration se trouve dans :

| | |
|---|---|
| macOS | `~/Library/Application Support/Cyberdog/` |
| Windows | `%APPDATA%\Cyberdog\` |
| Linux | `~/.config/Cyberdog/` |

(`servers/` et `actions/` contiennent un fichier JSON par élément, `settings.json` la langue et le thème.)

---

## 🛠️ Compiler depuis les sources

Prérequis : [Node.js](https://nodejs.org) 22+.

```sh
git clone https://github.com/pickywawa/cyberdog.git
cd cyberdog
npm install

npm start          # lancer l'app
npm test           # tests unitaires
npm run dist:mac   # .dmg macOS (arm64 + x64)       — à lancer sur un Mac
npm run dist:win   # installeur + portable Windows  — à lancer sur Windows
npm run dist:linux # AppImage + .deb Linux        — à lancer sur Linux
```

Les installeurs sont produits dans `dist/`. Les icônes se régénèrent depuis `src/assets/icon.svg` avec `npm run icons` (macOS).

### Releases (CI/CD)

| Workflow | Déclencheur | Rôle |
|---|---|---|
| [`ci.yml`](.github/workflows/ci.yml) | chaque push / pull request | lance les tests sous Linux et macOS |
| [`release.yml`](.github/workflows/release.yml) | tag `v*` (ou lancement manuel) | lance les tests, compile les installeurs macOS, Windows et Linux et publie la release GitHub avec `SHA256SUMS.txt`. Les builds macOS sont signés avec un certificat Developer ID et notarisés quand les secrets Apple sont définis ; les forks sans secrets obtiennent des builds non signés |

Pour publier une nouvelle version :

```sh
npm version patch        # ou minor / major : met à jour package.json et crée le tag v*
git push --follow-tags   # tests, compilation, signature (macOS) et publication de la release GitHub
```

Le certificat de signature, la clé de notarisation et les secrets GitHub sont décrits dans [docs/release-signing.md](docs/release-signing.md).

---

## 🧱 Technique

Electron · [ssh2](https://github.com/mscdex/ssh2) (SFTP, shell, exec) · [xterm.js](https://xtermjs.org) · HTML/CSS/JS pur (ni framework, ni bundler).

```
src/main.js        process principal : SSH/SFTP, stockage, IPC
src/renderer.js    explorateur, onglets, terminal, recherche
src/panels.js      tableau de bord santé, actions rapides
src/ops.js         services, logs en direct, Docker
src/archive.js     détection des archives, commandes de désarchivage et de compression
src/health.js      script de santé distant + parseurs
src/editor-panel.js  éditeur intégré (Monaco)
src/transfers.js   file de transferts, conflits et reprise
src/shortcuts.js   raccourcis clavier
src/i18n.js        traductions (14 langues, fichiers dans src/locales/)
```

## 🌐 Site web

Le site vitrine bilingue est hébergé sur [pickywawa.github.io/cyberdog](https://pickywawa.github.io/cyberdog/). Ses fichiers statiques sont dans [site/](site/), déployés par GitHub Actions lorsqu’ils changent sur main. Prévisualisation locale : `python3 -m http.server 8765 --directory site`. Les pages comparatives (Cyberduck, Termius, WinSCP, en anglais et en français) et le plan du site sont générés par `python3 tools/build-compare-pages.py` à partir de [tools/compare_data.py](tools/compare_data.py) : modifiez les données, puis lancez le script.

## 📰 Notes de version

Chaque version se trouve sur la page des [releases GitHub](https://github.com/pickywawa/cyberdog/releases).

### 1.20.1

- Corrigé : sur macOS, Cyberdog ne demande plus à « accéder aux données d'autres apps » à chaque ouverture. L'accueil ne lit les favoris de WebSSH, Transmit (édition App Store) et Cyberduck qu'au moment où vous ouvrez leur import.

### 1.20.0

- **Mises à jour automatiques** : l'installeur Windows, l'app macOS et l'AppImage installent eux-mêmes les mises à jour. Avec **Installer les mises à jour automatiquement** (Paramètres › Mises à jour, l'ancienne option « Télécharger les mises à jour automatiquement », dont la valeur est conservée), une nouvelle version se télécharge en arrière-plan et s'installe à la prochaine fermeture de Cyberdog. Le badge **Nouveau** l'installe tout de suite et relance l'app. Le paquet .deb s'installe au clic, après la demande du mot de passe administrateur. Cette mise à jour-ci s'installe encore comme avant : l'installation automatique s'applique à partir de la version suivante.

### 1.19.0

- **À l'ouverture d'un serveur** : ouvrir le terminal automatiquement, lancer une action rapide à la connexion (son résultat s'affiche dans la vue Actions rapides) et taper le script d'une action dans chaque nouveau terminal, par exemple pour changer de dossier ou charger un environnement. Réglable pour tous les serveurs dans Paramètres › Serveurs, ou par serveur dans sa section Comportement ([#6](https://github.com/pickywawa/cyberdog/issues/6)).
- **Nouvel éditeur de serveur** : pages Connexion, Comportement, Bastion et Options, cartes de type de serveur, récapitulatif en direct et bouton **Tester la connexion**, désormais aussi pour les serveurs SSH directs. L'accès réseau reste direct tant qu'aucun bastion n'est choisi.
- **Paramètres redessinés**, dans le même style que l'éditeur de serveur.
- **Nouveaux thèmes** : Lavande, Sable et Menthe (clairs) et Nébuleuse (sombre).
- Corrigé : plus de cadre noir autour du terminal.

### 1.18.0

- **Terminal local** : un shell de votre ordinateur dans un onglet, ou en divisant le terminal pour le garder à côté de la session SSH (absent de l'édition Mac App Store).
- **Tunnels SSH** : redirections de ports locales (`-L`), distantes (`-R`) et dynamiques SOCKS5 (`-D`), enregistrées par serveur et démarrées ou arrêtées depuis le panneau Tunnels.
- **Bastions en chaîne** : un bastion peut lui-même passer par un autre bastion (jusqu'à 4 rebonds) ; `ProxyJump` et `ProxyCommand ssh -W` de `~/.ssh/config` sont importés ainsi.
- Corrigé : le terminal s'ouvre bien dans le dossier personnel sur les serveurs Windows ([#5](https://github.com/pickywawa/cyberdog/issues/5)).

### 1.17.0

- **Import depuis d'autres logiciels** : Cyberdog trouve tout seul Cyberduck, FileZilla, WinSCP, Transmit, WebSSH, MobaXterm, SecureCRT, PuTTY, Tabby, rclone et votre configuration SSH (VS Code Remote-SSH). La page d'accueil affiche une carte par logiciel avec les serveurs restant à importer ; un résumé permet de décocher des serveurs et de mettre à jour ceux déjà importés au lieu de les dupliquer.
- Les **mots de passe** sont importés quand le logiciel les garde lisibles (FileZilla, WinSCP, WebSSH, rclone, SecureCRT et MobaXterm avec leur mot de passe principal), chiffrés avec le trousseau du système ; le résumé explique pourquoi les autres ne le sont pas.
- S3, WebDAV, Azure et les stockages cloud sont aussi importés, pas seulement SFTP et FTP.

### 1.16.0

- **Bases de données** : une nouvelle vue trouve PostgreSQL, MySQL / MariaDB et Redis sur le serveur, en service ou dans des conteneurs Docker, et les ouvre avec les clients du serveur via SSH, le plus souvent sans mot de passe (`sudo -u postgres`, socket root de MariaDB, réglages du conteneur) ou avec des identifiants enregistrés par base. Aperçu, navigateur de données en lecture seule (tables, 100 lignes par page, structure et index ; clés et valeurs Redis), éditeur SQL / de commandes (lecture seule par défaut, imposée aussi par le serveur), sessions avec annulation / fin, utilisateurs et droits, journal du serveur, et sauvegardes (`pg_dump`, `mysqldump`, RDB de Redis) téléchargées en un clic.
- **Kubernetes** a sa propre vue, juste sous Docker dans la barre.
- **Barre de droite personnalisable** : un mode configuration pour réordonner les vues par glisser-déposer et masquer celles qui ne servent pas.
- *Gestionnaire de clés SSH* devient simplement **Clés SSH**.

### 1.15.0

- **Synchronisation de dossiers** : associez un dossier local à un dossier du serveur. **Comparer et synchroniser** montre les fichiers ajoutés, modifiés, supprimés et les conflits, chacun pouvant être décoché ; **Garder le serveur à jour** envoie ensuite chaque changement local tout seul, par la file de transferts. La suppression côté serveur est désactivée par défaut et jamais appliquée en masse sans vous. Clic droit > *Synchroniser avec un dossier local…*, nouvelle vue **Synchro** dans la barre de droite, badge sur les dossiers synchronisés, et bouton qui compare le volet local avec celui du serveur.
- **Tester et recharger depuis l’éditeur** : pour nginx, Apache, `sshd_config`, HAProxy, Caddy, les unités systemd, Docker Compose et sudoers, une barre affiche le service avec **Tester**, **Recharger**, **Redémarrer** et **Enregistrer et appliquer** (rechargé seulement si le test passe). Les erreurs sont soulignées sur leur ligne ; **Restaurer la version précédente** remet ce qu’il y avait avant votre dernier enregistrement.
- **Tâches planifiées** : une nouvelle vue réunit votre crontab, les crontabs système et les timers systemd, écrits en clair avec leurs prochaines exécutions. Ajoutez, modifiez, désactivez, supprimez et **lancez maintenant** vos tâches cron ; démarrez, activez ou désactivez les timers et suivez leur journal.
- **Kubernetes**, dans la vue Docker : contextes et namespaces, pods, workloads, services, ingress, nœuds et événements avec le `kubectl` du serveur (ou k3s / microk8s). Logs de pod en direct, shell dans un pod, describe, YAML, suppression d’un pod, redémarrage ou mise à l’échelle d’un workload.
- **Actions sur le conteneur depuis ses logs** : redémarrer, mettre en pause, arrêter / démarrer, recréer (`docker compose up -d --force-recreate`) et un shell dans le terminal du bas.
- **Raccourcis compatibles AZERTY** : ⌘Z sur un clavier AZERTY ne ferme plus l’onglet, et les raccourcis ne se déclenchent plus pendant la saisie dans l’éditeur.

### 1.14.0

- **Renommer d'un clic** : cliquez de nouveau sur le nom du fichier sélectionné pour le renommer (le nom est sélectionné sans son extension, comme dans le Finder). F2 et clic droit > Renommer fonctionnent toujours.
- **Afficher dans le Finder / l'Explorateur** : la notification « Téléchargé » et les téléchargements terminés de la liste des transferts ont un bouton qui montre le fichier sur votre ordinateur, comme dans un navigateur. La liste des transferts indique aussi l'heure de début et de fin et la durée de chaque transfert.
- **Actions propres à un serveur** : une action peut être réservée à un serveur (« Disponible pour » dans son formulaire). Elle n'apparaît que sur ce serveur et s'exporte avec lui.
- **Clic droit sur un serveur > Actions** : lancez directement une de ses actions (le serveur s'ouvre sur sa vue Actions), ou créez-en une.
- **Commandes Cyberdog dans les actions** : une ligne affichée par un script peut télécharger un fichier (`cyberdog:download`), ouvrir un fichier ou un dossier (`cyberdog:open`), ouvrir le terminal (`cyberdog:terminal`), actualiser l'explorateur, afficher un message ou ouvrir un lien web.
- **Actions qui demandent** : `cyberdog:select`, `cyberdog:input` et `cyberdog:buttons` affichent un formulaire (liste, texte, boutons) ; le script est ensuite relancé avec les réponses dans ses variables. Exemple : choisir un log dans une liste, puis le télécharger. Tout est expliqué avec le bouton ⓘ de la vue Actions.
- **Éditeur d'action plus grand**, avec un bouton qui l'agrandit à toute la fenêtre.

### 1.13.1

- **Un seul onglet au double-clic** : un double-clic sur un serveur de la liste l'ouvre une fois, et non deux.
- **Retour là où vous étiez** : un serveur rouvert revient dans le dernier dossier consulté (le dossier personnel si ce dossier n'existe plus).

### 1.13.0

- **Éditeur intégré** : un double-clic (ou Entrée) ouvre le fichier dans un éditeur intégré à Cyberdog, celui de VS Code (Monaco) : coloration syntaxique d'environ 80 langages, rechercher et remplacer, multi-curseur, raccourcis de VS Code. Plusieurs fichiers à la fois en onglets (quand ils ne tiennent plus, une liste en bout de barre les donne tous), division en deux, boutons minimap et retour à la ligne, ⌘S / Ctrl+S pour enregistrer, ⌘W / Ctrl+W pour fermer. Les fichiers gardent leur encodage (UTF-8 avec ou sans BOM, UTF-16, Windows-1252) et leurs fins de ligne ; un fichier modifié sur le serveur entre-temps n'est jamais écrasé sans demander. Les fichiers binaires et ceux de plus de 10 Mo s'ouvrent dans votre application habituelle, toujours modifiable dans Paramètres > Éditeur.
- **File de transferts** : jusqu'à 10 transferts simultanés (Paramètres > Général), pause et reprise, priorités, réordonnancement, relance des échecs, onglets File / Échoués / Terminés. Un téléchargement peut être ajouté à la file sans démarrer.
- **Fichier déjà présent** : écraser, écraser si plus récent, si la taille diffère, reprendre, garder les deux ou ignorer, avec « faire de même pour les fichiers suivants ».
- **Copier, couper, coller des fichiers** (⌘C / ⌘X / ⌘V, Ctrl sous Windows et Linux) entre dossiers, volets et serveurs ; dupliquer (⌘D) ; Déplacer vers… ; glisser sur un dossier pour déplacer, d'un volet à l'autre pour copier directement entre serveurs.
- **Explorateur** : chemin cliquable (un clic sur un dossier y va, un clic sur le dossier courant ou ⌘L pour taper un chemin), bouton Envoyer, filtre discret par nom (`*.log, node_modules`, fichiers cachés), Propriétés (⌘I) avec la taille d'un dossier, Copier l'URL, liens symboliques (SSH), permissions appliquées à tout un dossier (fichiers ou dossiers seulement), ouvrir un dossier dans un nouvel onglet, Tab pour passer d'un volet à l'autre, taper le début d'un nom pour le sélectionner.
- **Rouvrir les connexions au démarrage** rouvre maintenant chaque onglet dans ses dossiers, vue scindée comprise.

### 1.12.0

- **Créer une archive** ([#2](https://github.com/pickywawa/cyberdog/issues/2)) : clic droit > Compresser > `.tar.gz` ou `.zip` sur un ou plusieurs éléments (serveurs SSH). L'archive est créée sur le serveur, à côté de la sélection ; un fichier existant n'est jamais écrasé.
- **Actualisation après édition** ([#3](https://github.com/pickywawa/cyberdog/issues/3)) : quand un fichier ouvert depuis Cyberdog est enregistré et renvoyé, la liste de son dossier s'actualise : taille et date sont à jour tout de suite.
- **Changement de dossier plus rapide** ([#4](https://github.com/pickywawa/cyberdog/issues/4)) : ouvrir un dossier déjà listé (double-clic, `..`, retour, actualiser) ne demande plus qu'un aller-retour au serveur au lieu de quatre.

### 1.11.0

- **Raccourcis clavier** ([#1](https://github.com/pickywawa/cyberdog/issues/1)) : ⌘R / Ctrl+R ou F5 actualise la liste ; flèches et Maj+flèches déplacent et étendent la sélection, Entrée ouvre, ⌘↑ remonte au dossier parent, ⌘[ revient en arrière, ⌘A sélectionne tout, F2 renomme, ⌘⌫ / Suppr supprime, ⇧⌘N et ⌥⌘N créent un dossier ou un fichier, ⌘L modifie le chemin, ⇧⌘C copie le chemin. Onglets : ⌘1…9, Ctrl+Tab, ⌘W ; Ctrl+` ouvre ou ferme le terminal. ⌘/ (ou le bouton clavier de la barre latérale) les liste tous. Sous Windows et Linux, ⌘ devient Ctrl ; dans le terminal, les touches Ctrl restent au shell.

### 1.10.1

- **Versions macOS signées :** les apps macOS sont signées avec un certificat Apple Developer ID et notarisées : elles s'ouvrent sans avertissement Gatekeeper. Elles sont aussi disponibles avec Homebrew : `brew install --cask pickywawa/cyberdog/cyberdog`.
- **Bastions :** le test du trajet fonctionne de nouveau. Depuis la 1.8.0, il restait bloqué à la première étape.

### 1.10.0

- **14 langues d'interface :** dix de plus (espagnol, portugais, chinois, arabe avec affichage de droite à gauche, hindi, russe, japonais, coréen, turc et indonésien), avec leurs règles de pluriel.
- **Colonnes de l'explorateur redimensionnables.**
- **Comptes :** vérification de l'adresse e-mail à l'inscription et code à chaque connexion. Vous pouvez désormais **supprimer votre compte** dans *Paramètres → Connexion*.

### 1.9.0

- **Linux :** versions AppImage et `.deb`.

Notes précédentes :

<details>
<summary>Versions 1.6 à 1.8</summary>

#### Nouveautés de 1.8.0 : tout est gratuit, avec comptes et équipes

Toutes les fonctions sont gratuites. La connexion est facultative et ne sert qu’aux équipes : créez un compte avec votre email dans **Paramètres → Connexion**, créez une équipe, puis invitez vos collègues avec un **lien d’invitation** (valable 7 jours, à usage unique ou multiple, révocable). Le serveur vérifie les permissions à chaque opération à partir de votre session Supabase. Les mots de passe et clés SSH restent locaux, sauf si vous choisissez de les synchroniser pour un serveur partagé. Les coffres de secrets et les bastions SSH fonctionnent sans compte. L’ancien aperçu Premium et ses licences ont été supprimés.

#### Nouveautés de 1.7.0

- **Nouveaux types de serveur :** SMB / partages Windows (via le client SMB du système : `mount_smbfs` sur macOS, chemins UNC sous Windows), Azure Files, Dropbox, OneDrive et Google Drive (connexion OAuth dans le navigateur ; saisissez l'ID client de votre propre application, ou utilisez celui fourni par les mainteneurs).
- **WebDAV :** authentification Digest et jeton Bearer, détection automatique du schéma, redirections de même origine et option pour accepter les certificats non approuvés.
- **Proxy :** FTP, S3, Azure, WebDAV et les drives cloud peuvent passer par un proxy HTTP (CONNECT) ou SOCKS5, avec identifiants facultatifs (onglet Options).
- **Volet local :** un bouton à côté du bouton de scission ouvre les fichiers de cet ordinateur à côté du serveur. Masqué par défaut : à activer dans Réglages → Général. Glisser des fichiers entre les volets envoie ou télécharge ; supprimer dans le volet local envoie à la corbeille.
- **Reprise des transferts interrompus :** un transfert en échec ou annulé garde son plan ; **Reprendre** saute les fichiers terminés et continue le fichier partiel là où les deux extrémités le permettent (SFTP, FTP, local, SMB et lectures partielles de tous les protocoles ; les envois vers le stockage objet repartent du début pour ce fichier). Les transferts non terminés survivent à un redémarrage.
- **Copie de serveur à serveur** depuis le menu contextuel (**Copier vers un autre serveur…**), de connexion à connexion sans passer par le disque.

#### Aussi dans 1.7.0 : protocoles et aperçu des équipes

- **FTP :** envois en flux (la progression suit le réseau), permissions Unix (colonnes propriétaire, groupe, droits et **Permissions…** via `SITE CHMOD`) et import des sites FTP/FTPS de FileZilla, WinSCP et Cyberduck.
- **S3 :** profils AWS de `~/.aws` (clés, `credential_process`, IAM Identity Center après `aws sso login`, rôles) ou variables d'environnement, détection automatique de la région du bucket et **Copier le lien partagé** (URL présignée, 7 jours maximum).
- **Azure :** connexion Microsoft Entra ID (secret d'un principal de service, code appareil pour votre application, ou Azure CLI `az login`) et **Copier le lien partagé** (SAS en lecture seule) pour les serveurs à clé de compte.
- FTP et Azure ont désormais des tests automatiques (serveur FTP/FTPS en processus et émulateur Azurite).

#### Nouveautés de 1.7.0-beta.3

- **FTP / FTPS :** nouveau type de serveur, TLS explicite ou implicite, option pour accepter les certificats auto-signés et jusqu'à trois connexions de contrôle parallèles pour naviguer pendant les transferts.
- **Fournisseurs S3 :** préréglages Google Cloud Storage, Backblaze B2, Wasabi, DigitalOcean Spaces et Scaleway.
- **S3 amélioré :** jeton de session optionnel (identifiants temporaires, stocké chiffré), envoi multipart au-delà de 64 Mo et adressage virtual-hosted (`bucket.hôte`).
- **Azure Blob Storage :** nouveau type de serveur par clé de compte (SharedKey) ou jeton SAS ; les gros fichiers partent en blocs.

#### Nouveautés de 1.7.0-beta.2

- Modules d’équipe : espace personnel, équipes, serveurs et groupes/actions/chemins partagés, permissions et restauration des versions.
- Dix connecteurs de coffres locaux, dont TeamPass, Keeper Secrets Manager, Password Manager Pro, Devolutions Server et RDM sous Windows. Voir les [prérequis et limites](docs/secret-vaults.md).
- Paramètres avec navigation à gauche, fond adapté au thème, logos des coffres et icône Enregistrer.

#### Nouveautés de la version 1.6.3

Le panneau de droite peut être réduit jusqu’à 290 px (environ 60 % de l’ancienne largeur minimale). Glissez sa bordure gauche pour le redimensionner ; la largeur choisie est mémorisée.

#### Nouveautés de la version 1.6.2

- **Restauration facultative de la session :** activez **Rouvrir les connexions au démarrage** dans Paramètres → Général pour rouvrir les onglets serveurs et terminaux laissés ouverts à la fermeture. L’option est décochée par défaut et aucune commande n’est rejouée. Seules les références aux serveurs configurés et la présence du terminal sont enregistrées. Les serveurs supprimés sont ignorés et désactiver l’option efface la session mémorisée.
- **Chemins partagés :** la fenêtre d’enregistrement propose **Disponible sur tous les serveurs**, décochée par défaut depuis l’explorateur. Cochez-la pour partager le chemin ; sinon, il reste associé au serveur courant. Ce choix peut aussi être modifié sur un chemin existant.
- **Nouveau site web :** présentation, captures et téléchargements macOS / Windows sur [pickywawa.github.io/cyberdog](https://pickywawa.github.io/cyberdog/). Le site est disponible en français et anglais, adapté au mobile, avec une galerie interactive et le respect des préférences de réduction des animations.

</details>

## 📄 Licence

[MIT](LICENSE) © pickywawa
