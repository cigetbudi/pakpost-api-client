import React from 'react';
import {DesktopUiScaleController} from './features/settings/components/DesktopUiScaleController.jsx';
import {DesktopUpdateNotice} from './features/settings/components/DesktopUpdateNotice.jsx';
import { useWorkbenchController } from './app/hooks/useWorkbenchController.jsx';
import { WorkbenchView } from './app/components/WorkbenchView.jsx';

/** PakPost entry: a thin composition boundary for Web and future Tauri. */
export default function App() {
  const model = useWorkbenchController();
  return <><DesktopUiScaleController/><WorkbenchView model={model} /><DesktopUpdateNotice/></>;
}
