import {ProfileMenu} from './ProfileMenu.jsx';
import {EnvironmentSelect} from '../../features/environments/components/EnvironmentSelect.jsx';
import {isTauriDesktop} from '../../features/collections/services/desktopLocalRepository.js';

// Presentation-only composition: state, API calls and mutation stay in App until their controllers are extracted.
// Each dependency is explicit so this component can be tested independently.
export function AppHeader(props) {
  const {
    GOOGLE_CLIENT_ID, Link2, LogIn, LogOut, RetroSelect, STORAGE_LOCAL, STORAGE_WORKSPACE,
    Search, Settings2, activeEnvId, activeWorkspace, currentEnvironments, envScope, googleLinked,
    isDarkAppearance, logout, me, openContext, selectedWs, setActiveEnvId, setAuthOpen,
    setCommandIndex, setCommandOpen, setCommandQuery, setGoogleLinkError, setGoogleLinkOpen, setGoogleLinkPassword, storageScope,
    theme, token, updateStorageScope, workspaces, setPage, setSettingsCategory, onOpenSecurity,
  } = props;
  return <>
    <header className="pp-top">
      <div className="pp-logo pp-branding" aria-label="Pakpost"><img src={isDarkAppearance(theme)?"/branding/pakpost-logo-dark.svg":"/branding/pakpost-logo-light.svg"} alt="Pakpost" width="155" height="48" decoding="async"/></div>
      <button className="pp-top-search" type="button" aria-label="Search requests and commands" onClick={()=>{setCommandQuery('');setCommandIndex(0);setCommandOpen(true);}}><Search size={15}/><span>Search requests and commands</span><kbd>Ctrl K</kbd></button>
      <div className="pp-top-right">
        <div className="pp-env-top pp-unified-storage-top">
          <span>STORAGE</span>
          {token?<RetroSelect ariaLabel="Storage location for collections and environments" title="Controls storage for both Collections and Environments" className="pp-top-scope" value={storageScope} onChange={updateStorageScope} options={[{value:STORAGE_LOCAL,label:'Local · Browser'},{value:STORAGE_WORKSPACE,label:'Cloud Storage',disabled:!selectedWs}]}/>:<span className="pp-top-env-local" title="Sign in to use Cloud Storage">Local · Browser</span>}
          {token&&envScope===STORAGE_WORKSPACE&&<span className="pp-workspace-indicator" title={`Active environment workspace: ${activeWorkspace?.name||'Select workspace'}`}>{activeWorkspace?.name||'Select workspace'}</span>}
          <span className="pp-top-env-label">ENV</span>
          <EnvironmentSelect key={`${envScope}:${selectedWs||'local'}:${me?.id||'guest'}`} ariaLabel="Active environment" title={envScope===STORAGE_WORKSPACE?`Environment for ${workspaces.find(w=>w.id===selectedWs)?.name||'selected workspace'}`:'Local environment'} className="pp-top-environment" value={activeEnvId} onChange={setActiveEnvId} options={[{value:'',label:'No environment'},...currentEnvironments.map(e=>({value:e.id,label:e.name}))]}/>
          <button title="Manage environments" onClick={()=>openContext('environments')}><Settings2 size={16}/></button>
        </div>
        <span className="pp-connection"><span/> Local development</span>
        {me ? <ProfileMenu me={me} logout={logout} onOpenSecurity={onOpenSecurity}
          canLinkGoogle={!!GOOGLE_CLIENT_ID&&!googleLinked}
          onConnectGoogle={()=>{setGoogleLinkError('');setGoogleLinkPassword('');setGoogleLinkOpen(true);}}/>
          : <button className="pp-signin" onClick={() => {
              if (isTauriDesktop()) {
                setSettingsCategory('connections');
                setPage('settings');
              } else {
                setAuthOpen(true);
              }
            }}><LogIn size={15}/> Sign in</button>}

      </div>
    </header>
  </>;
}
