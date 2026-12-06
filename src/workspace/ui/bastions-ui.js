// Server editor and SSH challenge UI.
function bastionText(key){return t('bastion.'+key)}
const editorCopy={fr:{localSecret:'Le secret reste chiffré dans le stockage sécurisé de ce poste et ne sera pas synchronisé.',key:'Clé SSH',passwordLabel:'Mot de passe',chooseKey:'Choisir une clé SSH…',browseKey:'Choisir un fichier…',storedKey:'Clé enregistrée',addTag:'Ajouter une étiquette',removeTag:'Retirer l’étiquette',keyMissing:'Sélectionnez une clé SSH.',localLabel:'Local',viaTitle:'Via un bastion',authTag:'Identifiants personnels',oneHop:'Jusqu’à 4 bastions en chaîne (un seul pour un serveur partagé)',trustTitle:'Empreinte de chaque serveur',keyTitle:'Vos clés restent sur ce poste',mfaTitle:'Codes MFA éphémères',routeTitle:'Le trajet reste obligatoire',options:'Autres options',website:'Site internet',tags:'Étiquettes',downloads:'Dossier de téléchargement',tagsHelp:'Séparez les étiquettes par une virgule.',local:'Configuration conservée sur cet ordinateur.',password:'Le mot de passe reste chiffré sur cet ordinateur, dans le stockage sécurisé du système. Il ne sera pas synchronisé.',stored:'Un mot de passe est déjà enregistré dans le stockage sécurisé de ce poste.',change:'Modifier',saveLocal:'Enregistrement de la configuration…',delete:'Suppression du serveur…',required:'Champs obligatoires',emptyTest:'Aucun test lancé.',testTitle:'Tester avant d’enregistrer',securityTitle:'Deux connexions, deux identités vérifiées',saveHint:'Le trajet sera utilisé par les fichiers, le terminal et les diagnostics.',stepConfig:'Configuration et droits',stepBastion:'Connexion SSH au bastion',stepChannel:'Canal vers le serveur cible',stepTarget:'Authentification SSH de la cible',stepSftp:'Vérification SFTP',waiting:'En attente',device:'Votre ordinateur',ssh:'SSH / SFTP'},en:{localSecret:'The credential stays encrypted in this computer’s secure storage and will not be synchronized.',key:'SSH key',passwordLabel:'Password',chooseKey:'Select an SSH key…',browseKey:'Choose a file…',storedKey:'Saved key',addTag:'Add a tag',removeTag:'Remove tag',keyMissing:'Select an SSH key.',localLabel:'Local',viaTitle:'Via a bastion',authTag:'Personal credentials',oneHop:'Up to 4 chained bastions (one for a shared server)',trustTitle:'Each server’s fingerprint',keyTitle:'Your keys stay on this computer',mfaTitle:'Ephemeral MFA codes',routeTitle:'The route stays mandatory',options:'Other options',website:'Website',tags:'Tags',downloads:'Download folder',tagsHelp:'Separate tags with commas.',local:'Configuration stored on this computer.',password:'The password stays encrypted on this computer in the system’s secure storage. It will not be synchronized.',stored:'A password is already saved in this computer’s secure storage.',change:'Change',saveLocal:'Saving configuration…',delete:'Deleting server…',required:'Required fields',emptyTest:'No test run yet.',testTitle:'Test before saving',securityTitle:'Two connections, two verified identities',saveHint:'Files, terminal and diagnostics will use this route.',stepConfig:'Configuration and permissions',stepBastion:'SSH connection to bastion',stepChannel:'Channel to target server',stepTarget:'Target SSH authentication',stepSftp:'SFTP verification',waiting:'Waiting',device:'Your computer',ssh:'SSH / SFTP'}}
// <mas-omit> texts of the Cyberdog account (shared servers and synchronized credentials)
Object.assign(editorCopy.fr,{routeSync:'Le nom de la cible est résolu depuis le bastion. Les secrets synchronisés sont accessibles aux membres autorisés.',syncedTag:'Secret synchronisé',syncedTitle:'Secrets synchronisés avec votre accord',sync:'Conserver le secret synchronisé',syncNote:'Le secret sera chiffré sur Supabase. Les membres autorisés de cet espace pourront l’utiliser.',personal:'Configuration synchronisée dans votre espace personnel.',team:'Configuration partagée avec les membres de cette équipe.',saveCloud:'Enregistrement dans Supabase et actualisation des serveurs…',pending:'Chargement des serveurs distants…',teams:'Teams'});Object.assign(editorCopy.en,{routeSync:'The target name is resolved through the bastion. Synchronized credentials are accessible to authorized members.',syncedTag:'Synchronized credential',syncedTitle:'Credentials synchronized with your consent',sync:'Keep the credential synchronized',syncNote:'The credential will be encrypted on Supabase. Authorized members of this space will be able to use it.',personal:'Configuration synchronized in your personal space.',team:'Configuration shared with this team’s members.',saveCloud:'Saving to Supabase and refreshing servers…',pending:'Loading remote servers…',teams:'Teams'})
// </mas-omit>
// <mas-only> editorCopy.fr.oneHop='Jusqu’à 4 bastions en chaîne';editorCopy.en.oneHop='Up to 4 chained bastions'
// The bastions in front of a server, from the first one dialed; null when the route is broken or loops.
function routeChain(server){const out=[],seen=new Set([server.id]);let current=server;while(current?.networkAccess?.mode==='bastion'){const b=servers.find(v=>v.id===current.networkAccess.bastionId);if(!b||seen.has(b.id))return null;seen.add(b.id);out.unshift(b);current=b;if(out.length>4)return null}return out}
function editorText(key){return (editorCopy[lang]||editorCopy.en)[key]||key}
// texts of the server editor layout (sections, summary, connection test)
Object.assign(editorCopy.fr,{createSub:'Ajoutez une connexion SSH, FTP, S3, WebDAV, etc.',editSub:'Modifiez les paramètres de cette connexion.',serverType:'Type de serveur',otherType:'Autre',secConnection:'Connexion',secConnectionSub:'Type et accès',secConnectionDesc:'Choisissez le type de serveur et renseignez les informations essentielles.',secBehavior:'Comportement',secBehaviorSub:'Actions et ouverture',secBehaviorDesc:'Ouverture, actions à la connexion, actions au terminal',secOptions:'Options',secOptionsTitle:'Options avancées',secOptionsSub:'Avancées (facultatif)',secOptionsDesc:'Site internet, étiquettes, dossier de téléchargement…',optional:'facultatif',hostLabel:'Hôte',userLabel:'Identifiant',authLabel:'Authentification',locationLabel:'Emplacement',summary:'Récapitulatif',nextTitle:'Et après ?',next1:'Testez la connexion avant d’enregistrer',next2:'Accès rapide depuis la liste des serveurs',next3:'Paramètres modifiables à tout moment',testRun:'Tester la connexion',testSshOnly:'Le test est disponible pour les serveurs SSH.',testOkDirect:'Connexion SSH et SFTP vérifiées. La fiche n’a pas été enregistrée.',stepDirect:'Connexion et authentification SSH',viaSub:'Serveur intermédiaire (jump host)',viaShort:'Via',keyValid:'Clé SSH valide ({type})',keyEncrypted:'Clé protégée par une phrase secrète ({type}), demandée à la connexion',help:'Besoin d’aide ?',proxyVia:'Proxy {type}','direct.timeout':'Le délai de connexion au serveur est dépassé.','direct.authentication_failed':'Authentification SSH refusée par le serveur.','direct.connection_failed':'Connexion SSH impossible vers ce serveur.','direct.connection_closed':'Connexion interrompue par le serveur.','direct.connection_lost':'La connexion a été interrompue.','direct.hostkey_changed':'Empreinte SSH modifiée : connexion bloquée. Faites vérifier l’identité du serveur.'})
Object.assign(editorCopy.en,{createSub:'Add an SSH, FTP, S3, WebDAV connection, and more.',editSub:'Change the settings of this connection.',serverType:'Server type',otherType:'Other',secConnection:'Connection',secConnectionSub:'Type and access',secConnectionDesc:'Choose the server type and fill in the essentials.',secBehavior:'Behavior',secBehaviorSub:'Actions and opening',secBehaviorDesc:'Opening, actions on connect, terminal actions',secOptions:'Options',secOptionsTitle:'Advanced options',secOptionsSub:'Advanced (optional)',secOptionsDesc:'Website, tags, download folder…',optional:'optional',hostLabel:'Host',userLabel:'Login',authLabel:'Authentication',locationLabel:'Location',summary:'Summary',nextTitle:'What next?',next1:'Test the connection before saving',next2:'Quick access from the server list',next3:'Settings can be changed at any time',testRun:'Test connection',testSshOnly:'Testing is available for SSH servers.',testOkDirect:'SSH connection and SFTP verified. The server configuration was not saved.',stepDirect:'SSH connection and authentication',viaSub:'Intermediate server (jump host)',viaShort:'Via',keyValid:'Valid SSH key ({type})',keyEncrypted:'Passphrase-protected key ({type}), asked when connecting',help:'Need help?',proxyVia:'{type} proxy','direct.timeout':'Connection to the server timed out.','direct.authentication_failed':'SSH authentication denied by the server.','direct.connection_failed':'Unable to open an SSH connection to this server.','direct.connection_closed':'Connection closed by the server.','direct.connection_lost':'The connection was interrupted.','direct.hostkey_changed':'Changed SSH fingerprint: connection blocked. Verify the server identity independently.'})
// Server editor: one scrolling page in sections (connection, behavior, options) beside a live summary.
// The navigation follows the scroll; the optional sections stay folded until opened from the navigation or their bar.
const SERVER_TYPE_ICONS={ssh:'terminal',ftp:'transfer',s3:'box',webdav:'layers',smb:'folder',azure:'cloud',azurefiles:'cloud',dropbox:'cloud',onedrive:'cloud',gdrive:'cloud'}
const PRIMARY_SERVER_TYPES=['ssh','ftp','s3','webdav','smb']
const SHORT_TYPE_LABELS={ssh:'SSH / SFTP',ftp:'FTP / FTPS',s3:'S3',webdav:'WebDAV',smb:'SMB'}
const SERVER_FIELD_ICONS={name:'server',group:'folder',host:'network',port:'hash',user:'user',pass:'key',url:'link',bucket:'box',region:'globe',domain:'globe',profile:'user',tenant:'shield',clientId:'key',token:'key',preset:'cloud',security:'lock',azureAuth:'shield',authMethod:'shield',proxyType:'network',proxyHost:'network',proxyPort:'hash',proxyUser:'user',proxyPass:'key',website:'globe',tags:'tag',downloadDir:'download'}
// An input or a select behind an icon cell, with an optional trailing button.
function serverIconField(control,ico,trailing){return h('span',{className:'se-input'+(control.tagName==='SELECT'?' is-select':'')},h('span',{className:'se-ic',innerHTML:icon(ico)}),control,...(trailing?[trailing]:[]))}
const keyTypeLabel=type=>String(type||'SSH').replace(/^ssh-/,'').replace(/^ecdsa-sha2-.*/,'ECDSA').toUpperCase()
async function workspaceServerForm(server,{duplicate=false,seedTeamId=''}={}){
 const signedIn=!!accountState.signedIn,s=server||{teamId:seedTeamId},edit=!!server&&!duplicate,L=editorText
 const body=h('form',{className:'bastion-editor server-editor',noValidate:true})
 let closed=false,running=false,attemptId=null,closeDialog,saveBusy=false
 const fields={}

 // ---------- server type: cards, the rarer types behind "Other"
 const typeSelect=h('select',{disabled:!!server,hidden:true},...serverTypeOptions().map(([v,label])=>h('option',{value:v,textContent:label})));typeSelect.name='type';typeSelect.value=s.type||'ssh';fields.type=typeSelect
 const isSsh=()=>typeSelect.value==='ssh'
 const allTypes=serverTypeOptions(),primaryTypes=allTypes.filter(([v])=>PRIMARY_SERVER_TYPES.includes(v)),otherTypes=allTypes.filter(([v])=>!PRIMARY_SERVER_TYPES.includes(v))
 function chooseType(v){otherMenu.hidden=true;if(server||typeSelect.value===v)return;typeSelect.value=v;applyType()}
 const typeCard=([value,label])=>{const b=h('button',{type:'button',className:'se-type',role:'radio',title:label,onclick:()=>chooseType(value)},h('span',{className:'se-type-ic',innerHTML:icon(SERVER_TYPE_ICONS[value]||'server')}),h('span',{className:'se-type-label',textContent:SHORT_TYPE_LABELS[value]||label}),h('span',{className:'se-type-check',innerHTML:icon('check')}));b.dataset.type=value;return b}
 const otherMenu=h('div',{className:'se-type-menu',role:'menu',hidden:true},...otherTypes.map(([v,label])=>h('button',{type:'button',role:'menuitem',onclick:()=>chooseType(v)},h('span',{innerHTML:icon(SERVER_TYPE_ICONS[v]||'cloud')}),h('span',{textContent:label}))))
 const otherCard=h('button',{type:'button',className:'se-type se-type-other',role:'radio',ariaHasPopup:'menu',onclick:()=>{if(!server)otherMenu.hidden=!otherMenu.hidden}})
 const typeGrid=h('div',{className:'se-types',role:'radiogroup',ariaLabel:L('serverType')},...primaryTypes.map(typeCard),...(otherTypes.length?[h('div',{className:'se-type-more'},otherCard,otherMenu)]:[]))
 body.addEventListener('click',e=>{if(!e.target.closest('.se-type-more'))otherMenu.hidden=true})
 function paintTypes(){
  const v=typeSelect.value,other=otherTypes.find(([x])=>x===v)
  typeGrid.querySelectorAll('.se-type[data-type]').forEach(b=>{b.setAttribute('aria-checked',String(b.dataset.type===v));b.disabled=!!server&&b.dataset.type!==v})
  otherCard.setAttribute('aria-checked',String(!!other));otherCard.disabled=!!server&&!other
  otherCard.replaceChildren(h('span',{className:'se-type-ic',innerHTML:icon(other?SERVER_TYPE_ICONS[v]||'cloud':'more')}),h('span',{className:'se-type-label'},other?other[1]:L('otherType'),...(server?[]:[h('span',{className:'se-chev',innerHTML:icon('chevron-down')})])),h('span',{className:'se-type-check',innerHTML:icon('check')}))
 }

 // ---------- where the server is stored (header)
 // <mas-omit> this computer, the personal space or a team
 const scope=h('select',{},h('option',{value:'',textContent:t('space.local')}),...(accountState.personalSpaceId?[h('option',{value:accountState.personalSpaceId,textContent:t('space.personal')})]:[]),...accountState.teams.filter(v=>v.canEditServers||v.role==='owner').map(v=>h('option',{value:v.id,textContent:v.name})));scope.value=s.teamId||'';fields.teamId=scope
 const teams=accountState.teams.filter(v=>v.canEditServers||v.role==='owner')
 const location=h('div',{className:'server-location'}),scopeChoices=h('div',{className:'server-location-choices',role:'radiogroup',ariaLabel:t('space.location')}),scopeHelp=h('small',{}),teamSelect=h('select',{ariaLabel:L('teams')},...teams.map(v=>h('option',{value:v.id,textContent:v.name})))
 let scopeMode=scope.value?(scope.value===accountState.personalSpaceId?'personal':'team'):'local'
 for(const [value,label,ico]of [['local',L('localLabel'),'pin'],['personal',t('space.personal'),'cloud'],...(teams.length?[['team',teams.length===1?teams[0].name:L('teams'),'users']]:[])]){
  const radio=h('input',{type:'radio',name:'server-location',value,checked:scopeMode===value,disabled:value!=='local'&&(!signedIn||(value==='personal'?!accountState.personalSpaceId:!teams.length))});radio.onchange=()=>{scopeMode=value;scope.value=value==='local'?'':value==='personal'?accountState.personalSpaceId:teamSelect.value;desired='';gateway.value='';updateScope();populate()};scopeChoices.append(h('label',{},radio,h('span',{className:'se-loc-ic',innerHTML:icon(ico)}),h('span',{textContent:label})))
 }
 function updateScope(){location.hidden=!signedIn||!isSsh();teamSelect.hidden=scopeMode!=='team'||teams.length<2;if(scopeMode==='team')teamSelect.value=scope.value;scopeHelp.textContent=L(scopeMode);location.querySelectorAll('input').forEach(r=>r.checked=r.value===scopeMode)}
 function scopeName(){return scopeMode==='local'?L('localLabel'):scopeMode==='personal'?t('space.personal'):teams.find(v=>v.id===scope.value)?.name||L('teams')}
 teamSelect.onchange=()=>{scope.value=teamSelect.value;desired='';gateway.value='';populate()};location.append(scopeChoices,teamSelect,scopeHelp)
 // </mas-omit>
 // <mas-only> const scope={value:''},location=document.createTextNode('');fields.teamId=scope;let scopeMode='local';function updateScope(){}function scopeName(){return ''}

 // ---------- connection fields
 const input=(key,label,value,type='text',placeholder='',required=false)=>{const el=h('input',{type,value:value??'',placeholder,required,autocomplete:type==='password'?'new-password':'off'});el.name=key;fields[key]=el;return h('label',{className:'se-field'},h('span',{className:'se-label',textContent:label+(required?' *':'')}),serverIconField(el,SERVER_FIELD_ICONS[key]||'file'))}
 const group=h('select',{},h('option',{value:'',textContent:t('f.group_none')}));fields.group=group
 const groupField=h('label',{className:'se-field'},h('span',{className:'se-label',textContent:t('f.group')}),serverIconField(group,'folder'))
 const nameField=input('name',t('f.name'),duplicate?t('srv.copy_name',{name:s.name}):s.name,'text','Production API',true),hostField=input('host',t('f.host'),s.host,'text','192.168.1.10',true),portField=input('port',t('f.port'),s.port||22,'number','22',true),userField=input('user',t('f.user'),s.user,'text','root',true)
 fields.port.min='1';fields.port.max='65535';fields.port.step='1';fields.name.maxLength=120;fields.host.maxLength=255;fields.user.maxLength=128;fields.host.pattern='[^\\s\\/@]+'
 const nameRow=h('div',{className:'se-row se-row-name'},nameField,groupField),addressRow=h('div',{className:'se-row se-row-address'},hostField,portField)
 // fields of the other types: same definition as the community form (server-form.js)
 const keepPass=s.hasPass?t(duplicate?'f.pass_same':'f.pass_keep'):t('f.pass_ph'),storageDefs=storageFieldDefs(s,keepPass),storageInputs={}
 const storageRows=storageDefs.map(d=>{
  const el=d.type==='select'?h('select',{},...d.options.map(([v,label])=>h('option',{value:v,textContent:label}))):h('input',{type:d.type||'text',placeholder:d.placeholder||'',autocomplete:d.type==='password'?'new-password':'off'})
  if(d.type==='checkbox')el.checked=!!d.value;else el.value=d.value??''
  el.name=d.name;storageInputs[d.name]=el
  return d.type==='checkbox'?h('label',{className:'check se-check'},el,h('span',{textContent:d.label})):h('label',{className:'se-field'},h('span',{className:'se-label',textContent:d.label}),serverIconField(el,SERVER_FIELD_ICONS[d.map||d.name]||'sliders'))
 })
 const storageSection=h('div',{className:'se-grid storage-fields'},...storageRows.filter((_,i)=>storageDefs[i].tab!=='options'))
 // fields flagged tab:'options' (network, proxy) sit with the other options
 const networkSection=h('div',{className:'se-grid storage-fields'},...storageRows.filter((_,i)=>storageDefs[i].tab==='options'))
 const storageRaw=()=>Object.fromEntries(storageDefs.map(d=>[d.name,d.type==='checkbox'?storageInputs[d.name].checked:storageInputs[d.name].value]))
 function syncStorage(){const raw={type:typeSelect.value,...storageRaw()};storageDefs.forEach((d,i)=>{storageRows[i].hidden=!storageFieldShown(d,raw)});storageSection.hidden=[...storageSection.children].every(r=>r.hidden);networkSection.hidden=[...networkSection.children].every(r=>r.hidden)}
 Object.values(storageInputs).forEach(el=>el.addEventListener('change',syncStorage))

 // ---------- authentication: password or SSH key
 const authMode=h('select',{hidden:true},h('option',{value:'password'}),h('option',{value:'key'}));authMode.name='authMode';authMode.value=s.authMode||(s.key?'key':'password')
 const authTab=(value,ico,label)=>{const b=h('button',{type:'button',role:'tab',onclick:()=>{authMode.value=value;updateAuth();(value==='key'?keySelect:fields.pass).focus()}},h('span',{innerHTML:icon(ico)}),h('span',{textContent:label}));b.dataset.mode=value;return b}
 const authTabs=h('div',{className:'se-segment',role:'tablist',ariaLabel:lang==='fr'?'Méthode d’authentification':'Authentication method'},authTab('password','key',L('passwordLabel')),authTab('key','file-key',L('key')))
 const pass=h('input',{type:'password',placeholder:'••••••••',autocomplete:'new-password'});pass.name='pass';fields.pass=pass
 const changeButton=s.hasPass?h('button',{type:'button',className:'se-trail password-change',textContent:L('change'),onclick:e=>{fields.pass.disabled=false;fields.pass.value='';fields.pass.focus();e.currentTarget.remove();updateAuth()}}):null
 const passWrap=serverIconField(pass,'key',changeButton)
 const keySelect=h('select',{ariaLabel:L('key')},h('option',{value:'',textContent:L('chooseKey')}));keySelect.name='sshKey';let selectedKey=s.key||'',keys=[]
 const keyWrap=serverIconField(keySelect,'file',h('button',{type:'button',className:'se-trail se-trail-icon',innerHTML:icon('folder'),title:L('browseKey'),ariaLabel:L('browseKey'),onclick:()=>browseKey()}))
 const keyStatus=h('small',{className:'se-key-status'})
 const sync=h('input',{type:'checkbox',checked:edit&&s.teamId?!!s.hasSyncedCredential:true});sync.name='syncCredentials'
 const syncLabel=h('label',{className:'credential-sync'},sync,h('span',{textContent:L('sync')}))
 const passNote=h('small',{className:'field-note credential-note'},h('span',{innerHTML:icon('lock')}),h('span',{}))
 const authBlock=h('div',{className:'se-field se-auth'},h('span',{className:'se-label',textContent:L('authLabel')}),authTabs,passWrap,keyWrap,keyStatus,syncLabel,passNote)
 if(s.hasPass){fields.pass.disabled=true;fields.pass.value='••••••••'}
 const keyInfo=()=>keys.find(k=>k.path===keySelect.value)
 function paintKeyStatus(){const k=keyInfo(),stored=keySelect.value==='__stored__';keyStatus.hidden=authMode.value!=='key'||!k&&!stored;keyStatus.className='se-key-status'+(k?.encrypted?' warn':'');keyStatus.replaceChildren(h('span',{innerHTML:icon(k?.encrypted?'lock':'check')}),h('span',{textContent:stored?L('storedKey'):k?L(k.encrypted?'keyEncrypted':'keyValid').replace('{type}',keyTypeLabel(k.type)):''}))}
 function updateAuth(){
  const key=authMode.value==='key',remote=!!scope.value
  passWrap.hidden=key;keySelect.required=key;keyWrap.hidden=!key;syncLabel.hidden=!remote
  authTabs.querySelectorAll('button').forEach(b=>{b.setAttribute('aria-selected',String(b.dataset.mode===authMode.value))})
  passNote.lastChild.textContent=remote&&sync.checked?L('syncNote'):s.hasPass&&fields.pass.disabled&&!key?L('stored'):L('localSecret')
  const meta=gatewayGroup.querySelectorAll('.bastion-meta small');if(meta[1])meta[1].textContent=L(remote&&sync.checked?'syncedTag':'authTag')
  const item=securityBox.querySelectorAll('.bastion-security-item')[1];if(item){item.querySelector('strong').textContent=L(remote&&sync.checked?'syncedTitle':'keyTitle');item.querySelector('p').textContent=remote&&sync.checked?L('syncNote'):bastionText('auth_note')}
  if(mode.value==='bastion')routeNote.textContent=remote&&sync.checked?L('routeSync'):bastionText('network_note')
  paintKeyStatus();paintSummary()
 }
 function paintKeys(){keySelect.replaceChildren(h('option',{value:'',textContent:L('chooseKey')}),...((s.hasSyncedCredential||s.hasStoredKey)&&s.authMode==='key'?[h('option',{value:'__stored__',textContent:L('storedKey')})]:[]),...keys.map(k=>h('option',{value:k.path,textContent:k.path})),h('option',{value:'__browse__',textContent:'＋ '+L('browseKey')}));if(selectedKey&&!keys.some(k=>k.path===selectedKey)&&selectedKey!=='__stored__')keySelect.insertBefore(h('option',{value:selectedKey,textContent:selectedKey}),keySelect.lastChild);keySelect.value=selectedKey||((s.hasSyncedCredential||s.hasStoredKey)&&s.authMode==='key'?'__stored__':'');paintKeyStatus();paintSummary()}
 async function browseKey(){try{const key=await api.invoke('keys:choose');if(key){keys=keys.filter(k=>k.path!==key.path);keys.push(key);selectedKey=key.path}}catch(e){error.textContent=errText(e)}paintKeys()}
 api.invoke('keys:available').then(items=>{if(!closed){keys=items;paintKeys()}}).catch(()=>{})
 keySelect.onchange=()=>{if(keySelect.value==='__browse__')browseKey();else{selectedKey=keySelect.value;paintKeyStatus()}}
 sync.onchange=updateAuth
 const authRow=h('div',{className:'se-auth-rows'},userField,authBlock)

 // ---------- network access: direct or through a bastion
 const mode=h('select',{hidden:true},h('option',{value:'direct'}),h('option',{value:'bastion'}));mode.value=s.networkAccess?.mode||'direct'
 const networkChoice=(ico,title,sub)=>h('button',{type:'button',className:'network-choice'},h('span',{className:'nc-ic',innerHTML:icon(ico)}),h('span',{className:'nc-text'},h('strong',{textContent:title}),h('small',{textContent:sub})),h('span',{className:'nc-check',innerHTML:icon('check')}))
 const direct=networkChoice('monitor',bastionText('direct'),L('device')),via=networkChoice('server',L('viaTitle'),L('viaSub'))
 const gateway=h('select',{ariaLabel:bastionText('select')}),search=h('input',{placeholder:bastionText('search'),ariaLabel:bastionText('search')}),pathView=h('div',{className:'bastion-path'}),routeNote=h('p',{className:'note'}),error=h('p',{className:'err',role:'alert'})
 const gatewayGroup=h('div',{className:'bastion-gateway'},h('div',{className:'bastion-gateway-row'},h('label',{className:'se-field'},h('span',{className:'se-label',textContent:bastionText('select')}),serverIconField(gateway,'server')),h('button',{type:'button',className:'chip',textContent:'＋ '+bastionText('add'),onclick:async()=>{const previous=new Set(servers.map(v=>v.id));await workspaceServerForm(null,{seedTeamId:scope.value});servers=await api.invoke('servers:list');renderServers();const added=servers.find(v=>!previous.has(v.id)&&(v.teamId||'')===scope.value);if(added){desired=added.id;gateway.value=''}populate()}})),serverIconField(search,'search'),h('div',{className:'bastion-meta'},...['scope','authTag','oneHop'].map(key=>h('small',{textContent:key==='scope'?scopeName():L(key)}))))
 const securityBox=h('details',{className:'se-security'},h('summary',{},h('span',{innerHTML:icon('shield')}),h('span',{textContent:L('securityTitle')}),h('span',{className:'se-chev',innerHTML:icon('chevron-down')})),...['trust_note','auth_note','mfa_note','no_fallback'].map((key,i)=>h('div',{className:'bastion-security-item'},h('span',{textContent:['◇','⌘','◎','↗'][i]}),h('div',{},h('strong',{textContent:L(['trustTitle','keyTitle','mfaTitle','routeTitle'][i])}),h('p',{textContent:bastionText(key)})))),h('p',{className:'note',textContent:bastionText('security_note')}))
 if(edit&&s.networkAccess?.mode==='bastion')securityBox.append(h('button',{type:'button',className:'chip',textContent:bastionText('reset_trust'),onclick:async()=>{const v=await modal(bastionText('reset_trust'),[{name:'host',label:bastionText('reset_confirm')}],bastionText('reset_trust'));if(v){try{await api.invoke('bastions:forget-trust',s.id,v.host);toast(bastionText('reset_done'))}catch(e){error.textContent=bastionError(e)}}}}))
 const networkLabel=h('span',{className:'se-label se-label-info'},bastionText('network'),h('span',{className:'se-info',innerHTML:icon('info'),title:bastionText('direct_note')}))
 const networkBlock=h('div',{className:'se-network'},networkLabel,h('div',{className:'network-modes',role:'group',ariaLabel:bastionText('network')},direct,via),gatewayGroup,pathView,routeNote,securityBox)
 let desired=s.networkAccess?.bastionId||''
 function populate(){
  groupField.hidden=!groups.some(g=>(g.teamId||'')===scope.value);updateAuth();search.parentElement.hidden=servers.filter(v=>(v.teamId||'')===scope.value).length<=8
  const chosen=gateway.value||desired,scopeId=scope.value
  const usable=v=>{if(scopeId)return v.networkAccess?.mode!=='bastion';const before=routeChain(v);return !!before&&before.length<4&&!before.some(x=>x.id===s.id)}
  const items=servers.filter(v=>!v.loading&&v.id!==s.id&&(v.teamId||'')===scopeId&&usable(v)&&(!search.value||(v.name+' '+v.host).toLowerCase().includes(search.value.toLowerCase())))
  gateway.replaceChildren(h('option',{value:'',textContent:bastionText('choose')}),...items.map(v=>h('option',{value:v.id,textContent:`${v.name} · ${v.host}:${v.port}${v.vaultId?' · '+v.vaultName:''}${v.networkAccess?.mode==='bastion'?' · ↪ '+(routeChain(v)||[]).map(x=>x.name).join(' → '):''}`})))
  if(!items.some(v=>v.id===chosen)&&chosen)gateway.append(h('option',{value:chosen,textContent:bastionText('missing'),disabled:true}))
  gateway.value=chosen
  group.replaceChildren(h('option',{value:'',textContent:t('f.group_none')}),...groups.filter(g=>(g.teamId||'')===scopeId).map(g=>h('option',{value:g.id,textContent:g.name})));group.value=s.group||''
  const meta=gatewayGroup.querySelector('.bastion-meta small');if(meta)meta.textContent=scopeName()
  drawRoute()
 }
 function drawRoute(){
  const routed=mode.value==='bastion';gatewayGroup.hidden=!routed;pathView.hidden=!routed;routeNote.hidden=!routed;securityBox.hidden=!routed;gateway.required=routed
  direct.setAttribute('aria-pressed',String(!routed));via.setAttribute('aria-pressed',String(routed))
  const b=servers.find(v=>v.id===gateway.value),nodes=[[bastionText('this_device'),L('device')],...(routed?[...(b?routeChain(b)||[]:[]).map(x=>[x.name,`${x.host}:${x.port}`]),[b?.name||bastionText('choose'),b?`${b.host}:${b.port}`:'']]:[]),[fields.name.value||t('f.host'),`${fields.host.value||'serveur.example.com'}:${fields.port.value||22}`]]
  pathView.replaceChildren(...nodes.flatMap(([name,sub],i)=>[...(i?[h('span',{className:'route-arrow',textContent:'→'})]:[]),h('div',{className:'route-node'},h('strong',{textContent:name}),h('small',{textContent:sub}))]))
  routeNote.textContent=routed&&scope.value&&sync.checked?L('routeSync'):bastionText('network_note')
  test.disabled=running||!isSsh();cancel.hidden=!running;testHint.hidden=isSsh()
  paintSummary()
 }
 function collect(){return{id:edit?s.id:undefined,copyFrom:duplicate?s.id:undefined,...storagePayload({...Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.value])),...storageRaw()},storageDefs),tags:[...new Set([...tagValues,...fields.tags.value.split(',').map(v=>v.trim()).filter(Boolean)])],networkAccess:mode.value==='bastion'?{version:1,mode:'bastion',bastionId:gateway.value}:{version:1,mode:'direct'}}}
 function draft(){const value=collect();value.authMode=authMode.value;value.syncCredentials=!!scope.value&&sync.checked;if(value.type==='ssh'&&(fields.pass.disabled||value.authMode==='key'))delete value.pass;if(value.authMode==='key'&&keySelect.value&&!keySelect.value.startsWith('__'))value.key=keySelect.value;return value}

 // ---------- behavior (this computer's settings, see launchSection in panels.js) and other options
 const launch=launchSection(edit?server:null,server)
 let tagValues=[...(s.tags||[])]
 const tagField=input('tags',L('tags'),'','text',L('addTag')),tagChips=h('div',{className:'tag-chips'}),tagError=h('small',{className:'err',role:'status'})
 function paintTags(){tagChips.replaceChildren(...tagValues.map(value=>h('span',{className:'server-tag'},h('span',{textContent:value}),h('button',{type:'button',ariaLabel:L('removeTag')+' '+value,innerHTML:icon('x'),onclick:()=>{tagValues=tagValues.filter(v=>v!==value);paintTags()}}))))}
 function addTags(){const incoming=fields.tags.value.split(',').map(v=>v.trim()).filter(Boolean),next=[...new Set([...tagValues,...incoming])];if(next.length>30||next.some(v=>v.length>64)){tagError.textContent=lang==='fr'?'30 étiquettes maximum, 64 caractères par étiquette.':'Maximum 30 tags, 64 characters each.';return false}tagValues=next;fields.tags.value='';tagError.textContent='';paintTags();return true}
 fields.tags.onkeydown=e=>{if(e.key==='Enter'||e.key===','){e.preventDefault();addTags()}else if(e.key==='Backspace'&&!fields.tags.value){tagValues.pop();paintTags()}};fields.tags.onblur=()=>addTags();tagField.append(tagChips,tagError);paintTags()
 const otherFields=h('div',{className:'se-grid'},input('website',L('website'),s.website,'url','https://example.com'),input('downloadDir',L('downloads'),s.downloadDir,'text','/Users/alex/Downloads'),tagField)
 if(!s.downloadDir)api.invoke('app:downloads').then(value=>{if(!closed&&!fields.downloadDir.value)fields.downloadDir.value=value}).catch(()=>{})

 // ---------- sections and their navigation
 const sections=[
  {key:'connection',title:L('secConnection'),sub:L('secConnectionSub'),desc:L('secConnectionDesc')},
  {key:'behavior',title:L('secBehavior'),sub:L('secBehaviorSub'),desc:L('secBehaviorDesc'),optional:true},
  {key:'options',title:L('secOptions'),bar:L('secOptionsTitle'),sub:L('secOptionsSub'),desc:L('secOptionsDesc'),optional:true},
 ]
 const byKey=Object.fromEntries(sections.map(x=>[x.key,x]))
 for(const sec of sections){
  sec.num=h('span',{className:'se-num'});sec.content=h('div',{className:'se-section-body'})
  sec.head=sec.optional
   ?h('button',{type:'button',className:'se-section-head se-fold',ariaExpanded:'false',ariaControls:'se-body-'+sec.key,onclick:()=>sec.content.hidden?openSection(sec):foldSection(sec)},sec.num,h('span',{className:'se-head-text'},h('strong',{},sec.bar||sec.title,h('small',{textContent:' ('+L('optional')+')'}))),h('span',{className:'se-head-desc',textContent:sec.desc}),h('span',{className:'se-chev',innerHTML:icon('chevron-down')}))
   :h('div',{className:'se-section-head'},sec.num,h('div',{className:'se-head-text'},h('h4',{textContent:sec.title}),h('p',{textContent:sec.desc})))
  sec.content.id='se-body-'+sec.key;if(sec.optional)sec.content.hidden=true
  sec.el=h('section',{className:'se-section'+(sec.optional?' optional':''),ariaLabel:sec.title},sec.head,sec.content)
  sec.navNum=h('span',{className:'se-num'})
  sec.nav=h('button',{type:'button',className:'se-nav-item',onclick:()=>goTo(sec)},sec.navNum,h('span',{className:'se-nav-text'},h('strong',{textContent:sec.title}),h('small',{textContent:sec.sub})))
 }
 byKey.connection.content.append(
  h('div',{className:'se-field'},h('span',{className:'se-label',textContent:L('serverType')}),typeGrid,typeSelect),
  nameRow,addressRow,storageSection,authRow,mode,networkBlock)
 byKey.behavior.content.append(launch.el)
 byKey.options.content.append(otherFields,networkSection)
 const nav=h('nav',{className:'se-nav',ariaLabel:L('summary')},...sections.map(x=>x.nav))
 const scroller=h('div',{className:'se-scroll'},...sections.map(x=>x.el))
 let active=null,programmatic=false
 const visibleSections=()=>sections.filter(x=>!x.el.hidden)
 function renumber(){visibleSections().forEach((x,i)=>{x.num.textContent=x.navNum.textContent=String(i+1)});for(const x of sections)x.nav.hidden=x.el.hidden}
 function setActive(sec){active=sec;for(const x of sections){x.nav.classList.toggle('active',x===sec);if(x===sec)x.nav.setAttribute('aria-current','step');else x.nav.removeAttribute('aria-current')}}
 // the section whose heading passed the top of the scrolled area; at the end, the last open section still in view
 function followScroll(){
  if(programmatic)return
  const box=scroller.getBoundingClientRect(),line=box.top+Math.min(120,scroller.clientHeight/3),list=visibleSections()
  let current=list[0]
  for(const x of list)if(x.el.getBoundingClientRect().top<=line)current=x
  if(scroller.scrollTop+scroller.clientHeight>=scroller.scrollHeight-4){const last=list.filter(x=>!x.content.hidden&&x.el.getBoundingClientRect().top<box.bottom).at(-1);if(last)current=last}
  if(current!==active)setActive(current)
 }
 function scrollToSection(sec){programmatic=true;setActive(sec);const top=Math.max(0,sec.el.offsetTop-16);if(Math.abs(scroller.scrollTop-top)<2||scroller.scrollHeight-scroller.clientHeight<=scroller.scrollTop&&top>scroller.scrollTop){programmatic=false;return}scroller.scrollTo({top,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})}
 function openSection(sec,{scroll=true}={}){sec.content.hidden=false;sec.head.setAttribute('aria-expanded','true');sec.el.classList.add('open');if(scroll)scrollToSection(sec)}
 function foldSection(sec){sec.content.hidden=true;sec.head.setAttribute('aria-expanded','false');sec.el.classList.remove('open');programmatic=false;followScroll()}
 function goTo(sec){if(sec.optional&&sec.content.hidden)openSection(sec);else scrollToSection(sec)}
 scroller.addEventListener('scroll',followScroll,{passive:true})
 scroller.addEventListener('scrollend',()=>{programmatic=false})
 for(const ev of ['wheel','touchstart','keydown'])scroller.addEventListener(ev,()=>{programmatic=false},{passive:true})

 // ---------- summary and connection test
 const summaryRows={}
 const summaryRow=(key,ico,label)=>{const value=h('span',{className:'se-sum-value'}),ic=h('span',{className:'se-sum-ic',innerHTML:icon(ico)}),row=h('div',{className:'se-sum-row'},ic,h('span',{className:'se-sum-key',textContent:label}),value);summaryRows[key]={row,value,ic};return row}
 const setRow=(key,value,ico)=>{const r=summaryRows[key];r.row.hidden=value==null;if(value!=null)r.value.textContent=value;if(ico)r.ic.innerHTML=icon(ico)}
 function paintSummary(){
  if(!summaryRows.type)return
  const v=typeSelect.value,ssh=v==='ssh',raw={type:v,...storageRaw()},dash='—'
  const pick=names=>{const d=storageDefs.find(d=>names.includes(d.map||d.name)&&storageFieldShown(d,raw));return d?String(raw[d.name]??'').trim():''}
  setRow('type',t('type.'+v),SERVER_TYPE_ICONS[v]||'server')
  setRow('name',fields.name.value.trim()||dash)
  const host=ssh?(fields.host.value.trim()?`${fields.host.value.trim()} : ${fields.port.value||22}`:''):pick(['host'])?pick(['host'])+(pick(['port'])?' : '+pick(['port']):''):(()=>{const url=pick(['url']);try{return url?new URL(url).host:''}catch{return url}})()
  setRow('host',host||dash)
  setRow('user',ssh?fields.user.value.trim()||dash:pick(['user'])||null)
  const k=keyInfo()
  setRow('auth',ssh?(authMode.value==='key'?L('key')+(k?' · '+k.name:keySelect.value==='__stored__'?' · '+L('storedKey'):''):L('passwordLabel')):null)
  const b=servers.find(x=>x.id===gateway.value),proxy=storageInputs.proxyType&&storageFieldShown(storageDefs.find(d=>d.name==='proxyType'),raw)?raw.proxyType:null
  setRow('network',ssh?(mode.value==='bastion'?(b?L('viaShort')+' '+b.name:L('viaTitle')):bastionText('direct')):proxy?(proxy==='none'?bastionText('direct'):L('proxyVia').replace('{type}',proxy==='http'?'HTTP':'SOCKS5')):null)
  setRow('location',signedIn&&ssh?scopeName():null)
 }
 const stepNames={config:'stepConfig',bastion:'stepBastion',channel:'stepChannel',target:'stepTarget',sftp:'stepSftp'}
 const steps=h('ol',{className:'bastion-test-steps',hidden:true});let currentStep=null
 function resetSteps(){const routed=mode.value==='bastion',list=routed?['config','bastion','channel','target','sftp']:['config','target','sftp'];currentStep=null;steps.hidden=false;steps.replaceChildren(...list.map((key,i)=>{const li=h('li',{},h('span',{className:'step-state',textContent:String(i+1)}),h('div',{},h('b',{textContent:L(key==='target'&&!routed?'stepDirect':stepNames[key])}),h('small',{textContent:L('waiting')})));li.dataset.step=key;return li}))}
 function phaseStep(key,text){const items=[...steps.children],index=items.findIndex(li=>li.dataset.step===key);if(index<0)return;items.slice(0,index).forEach(li=>{li.dataset.state='done';li.querySelector('.step-state').textContent='✓'});const li=items[index];li.dataset.state='active';li.querySelector('small').textContent=text;currentStep=li}
 const testError=e=>{const code=String(e?.message||'').replace(/^bastion\./,'');return mode.value!=='bastion'&&(editorCopy.en['direct.'+code])?L('direct.'+code):bastionError(e)}
 const testResult=h('div',{className:'bastion-test-result',role:'status',ariaLive:'polite',hidden:true}),testHint=h('small',{className:'se-test-hint',textContent:L('testSshOnly')})
 const test=h('button',{type:'button',className:'se-test-btn',onclick:async()=>{
  if(running||!valid())return
  running=true;attemptId=crypto.randomUUID();const routed=mode.value==='bastion'
  testResult.hidden=true;testResult.textContent='';testResult.className='bastion-test-result';resetSteps();phaseStep('config',L('stepConfig'));drawRoute()
  try{await api.invoke('bastions:test',draft(),attemptId);const ok=bastionText('test_success'),done=routed?ok:L('testOkDirect');phaseStep('sftp',done);const last=steps.lastChild;last.dataset.state='done';last.querySelector('.step-state').textContent='✓';testResult.textContent=done;testResult.classList.add('good')}
  catch(e){if(currentStep)currentStep.dataset.state='failed';testResult.textContent=testError(e);testResult.classList.add('bad')}
  finally{testResult.hidden=false;running=false;attemptId=null;if(!closed)drawRoute()}
 }},h('span',{innerHTML:icon('play')}),h('span',{textContent:L('testRun')}))
 const cancel=h('button',{type:'button',className:'se-test-cancel',textContent:t('btn.cancel'),hidden:true,onclick:()=>attemptId&&api.invoke('bastions:cancel',attemptId).catch(()=>{})})
 const summary=h('aside',{className:'se-summary'},h('div',{className:'se-sum-card'},
  h('h4',{},h('span',{innerHTML:icon('grid')}),h('span',{textContent:L('summary')})),
  h('div',{className:'se-sum-rows'},summaryRow('type','terminal',t('f.type')),summaryRow('name','server',t('f.name')),summaryRow('host','network',L('hostLabel')),summaryRow('user','user',L('userLabel')),summaryRow('auth','key',L('authLabel')),summaryRow('network','monitor',bastionText('network')),summaryRow('location','pin',L('locationLabel'))),
  h('div',{className:'se-next'},h('h5',{textContent:L('nextTitle')}),h('ul',{},...['next1','next2','next3'].map(key=>h('li',{},h('span',{innerHTML:icon('check')}),h('span',{textContent:L(key)}))))),
  h('div',{className:'se-test'},test,cancel,testHint,steps,testResult)))
 body.addEventListener('input',()=>paintSummary());body.addEventListener('change',()=>paintSummary())

 function valid(){
  if(!addTags()){goTo(byKey.options);return false}
  for(const key of ['name','host','user'])fields[key].value=fields[key].value.trim()
  const invalid=[...body.querySelectorAll('input,select')].find(el=>!el.checkValidity())
  if(invalid){const sec=sections.find(x=>x.el.contains(invalid));if(sec)goTo(sec);requestAnimationFrame(()=>invalid.reportValidity());return false}
  return true
 }
 const off=api.on('bastions:progress',event=>{if(event.attemptId!==attemptId)return;const text=(event.role==='bastion'&&event.name&&event.hops>1?`${event.name} (${event.hop}/${event.hops}) · `:'')+(event.code?testError(Error(event.code)):bastionText('phase_'+event.phase));const phase=event.phase;phaseStep(['closed','cancelled'].includes(phase)?currentStep?.dataset.step:['checking_sftp','ready'].includes(phase)?'sftp':phase==='opening_channel'?'channel':event.role==='target'?'target':event.role==='bastion'?'bastion':'config',text)})
 const done=()=>{if(closed)return;closed=true;if(typeof off==='function')off();if(attemptId)api.invoke('bastions:cancel',attemptId).catch(()=>{});fields.pass.value=''}
 const busy=h('div',{className:'server-editor-busy',hidden:true,role:'status',ariaLive:'polite'},h('span',{className:'server-spinner'}),h('span',{}))
 const save=h('button',{type:'submit',className:'primary'},h('span',{innerHTML:icon('save')}),h('span',{textContent:t('btn.save')}))
 body.onsubmit=async event=>{event.preventDefault();if(saveBusy||running||!valid())return;saveBusy=true;save.disabled=true;error.textContent='';busy.hidden=false;busy.lastChild.textContent=L(scope.value?'saveCloud':'saveLocal');body.setAttribute('aria-busy','true');const value=draft();const before=new Set(servers.map(v=>v.id));const controls=[...body.querySelectorAll('input,select,button')].filter(el=>!el.disabled);controls.forEach(el=>el.disabled=true);try{servers=await api.invoke('servers:save',value);renderServers();await saveLaunchPrefs(savedServerId(s,edit,before),value.type==='ssh'||(!value.type&&isSsh())?launch.value():{});saveBusy=false;closeDialog()}catch(e){error.textContent=bastionError(e)}finally{if(!fields.pass.disabled)fields.pass.value='';controls.forEach(el=>el.disabled=false);saveBusy=false;save.disabled=false;busy.hidden=true;body.setAttribute('aria-busy','false')}}
 const help=h('button',{type:'button',className:'se-help',onclick:()=>api.invoke('link:open','https://github.com/pickywawa/cyberdog#readme').catch(()=>{})},h('span',{innerHTML:icon('help')}),h('span',{textContent:L('help')}))
 const footer=h('footer',{className:'btns server-editor-foot'},help,h('div',{},h('button',{type:'button',textContent:t('btn.cancel'),onclick:()=>{if(!saveBusy)closeDialog()}}),save))
 body.append(h('div',{className:'se-layout'},nav,h('div',{className:'se-main'},scroller,error,busy),summary),footer)
 closeDialog=showAccountDialog(body,t(edit?'form.edit_title':'form.add_title'),'bastion-dialog server-editor-dialog',done,{canClose:()=>!saveBusy})
 const head=body.closest('.bastion-dialog').querySelector('.standalone-head'),close=head.lastChild
 head.replaceChildren(h('div',{className:'se-head-icon',innerHTML:icon('server')}),h('div',{className:'server-editor-title'},h('h3',{id:'account-dialog-title',textContent:t(edit?'form.edit_title':'form.add_title')}),h('small',{textContent:L(edit?'editSub':'createSub')})),location,close)
 function applyType(){
  const v=typeSelect.value,ssh=v==='ssh'
  launch.setVisible(ssh);byKey.behavior.el.hidden=!ssh;addressRow.hidden=!ssh;authRow.hidden=!ssh;networkBlock.hidden=!ssh
  fields.host.required=fields.port.required=fields.user.required=ssh;syncStorage()
  if(!ssh){mode.value='direct';authMode.value='password';scopeMode='local';scope.value='';desired='';gateway.value=''}
  paintTypes();renumber();updateScope();populate();followScroll()
 }
 function changeMode(value){if(attemptId)api.invoke('bastions:cancel',attemptId).catch(()=>{});mode.value=value;drawRoute()}
 direct.onclick=()=>changeMode('direct');via.onclick=()=>changeMode('bastion');search.oninput=populate;gateway.onchange=()=>{desired=gateway.value;drawRoute()}
 let endpointUnlocked=false
 const endpointChange=()=>{if(edit&&!endpointUnlocked&&['host','port','user'].some(k=>String(fields[k].value)!==String(s[k]))){endpointUnlocked=true;if(fields.pass.disabled){fields.pass.disabled=false;fields.pass.value='';changeButton?.remove()}}updateAuth();drawRoute()}
 fields.host.oninput=endpointChange;fields.user.oninput=endpointChange;fields.name.oninput=drawRoute;fields.port.oninput=endpointChange
 paintKeys();applyType();setActive(byKey.connection)
 await new Promise(resolve=>{const observer=new MutationObserver(()=>{if(!body.isConnected){observer.disconnect();resolve()}});observer.observe($('#modal'),{childList:true,subtree:true})});return true
}
function bastionError(error){const key=error.message;return key?.startsWith('bastion.')?t(key):key==='auth_required'?t('account.denied'):errText(error)}
let bastionPromptQueue=[],bastionActivePrompt=null
function processBastionPrompt(){
 if(bastionActivePrompt||!bastionPromptQueue.length)return
 const event=bastionPromptQueue.shift();let answered=false,close;const content=h('div',{className:'bastion-challenge'}),inputs=[]
 const respond=async value=>{if(answered)return;answered=true;try{await api.invoke('bastions:respond',event.id,value)}catch{}finally{inputs.forEach(i=>i.value='');close?.()}}
 content.append(h('p',{textContent:`${bastionText(event.role)} · ${event.endpoint}`}),h('p',{className:'note',textContent:event.type==='trust'?bastionText('trust_note'):(event.instructions?.startsWith('bastion.')?t(event.instructions):event.instructions||bastionText('mfa_note'))}))
 if(event.type==='trust')content.append(h('code',{className:'bastion-fingerprint',textContent:event.fingerprint}))
 else for(const prompt of event.prompts||[]){const input=h('input',{type:prompt.echo?'text':'password',autocomplete:'off'});inputs.push(input);content.append(h('label',{},prompt.prompt.startsWith('bastion.')?t(prompt.prompt):prompt.prompt,input))}
 content.append(h('p',{className:'note',textContent:bastionText('expires')}),h('div',{className:'btns'},h('button',{type:'button',textContent:t('btn.cancel'),onclick:()=>respond({accept:false})}),h('button',{type:'button',className:'primary',textContent:bastionText(event.type==='trust'?'trust_accept':'continue'),onclick:()=>respond({accept:true,responses:inputs.map(i=>i.value)})})))
 close=showAccountDialog(content,bastionText(event.type==='trust'?'trust_title':'auth_title'),'bastion-challenge-dialog',()=>{if(!answered){answered=true;api.invoke('bastions:respond',event.id,{accept:false}).catch(()=>{});inputs.forEach(i=>i.value='')}bastionActivePrompt=null;queueMicrotask(processBastionPrompt)})
 bastionActivePrompt={id:event.id,close:()=>{answered=true;close()}}
}
api.on('bastions:challenge',event=>{bastionPromptQueue.push(event);processBastionPrompt()})
api.on('bastions:challenge-closed',event=>{bastionPromptQueue=bastionPromptQueue.filter(p=>p.id!==event.id);if(bastionActivePrompt?.id===event.id)bastionActivePrompt.close()})
api.on('bastions:progress',event=>{
 for(const tab of tabs.filter(tb=>tb.server.id===event.serverId)){
  const loader=tab.openLoader;if(!loader)continue
  if(event.bastionName)tab.routeLabel=event.bastionName
  let text=loader.querySelector('.bastion-progress');if(!text){text=h('small',{className:'bastion-progress'});loader.append(text)}text.textContent=(event.role?bastionText(event.role)+(event.role==='bastion'&&event.name&&event.hops>1?` ${event.name} (${event.hop}/${event.hops})`:'')+' · ':'')+(event.code?bastionError(Error(event.code)):bastionText('phase_'+event.phase))
 }
})

function cancelBastionConnection(serverId){api.invoke('bastions:cancel-server',serverId).catch(()=>{})}

function connectionExtraLabel(s){if(s.networkAccess?.mode!=='bastion')return '';const hops=routeChain(s);return '↪ '+bastionText('via_short')+' '+(hops?.length?hops.map(b=>b.name).join(' → '):bastionText('missing'))}
