import '@fontsource-variable/figtree';
import { createRoot } from 'react-dom/client';
import type { Api, View } from '../shared/api';
import { AppProvider } from './app-context';
import { SettingsView } from './SettingsView';
import { TasksView } from './TasksView';
import { WidgetView } from './WidgetView';
import './styles.css';

declare global {
  interface Window {
    api: Api;
  }
}

const view = (new URLSearchParams(location.search).get('view') ?? 'widget') as View;
document.body.dataset.view = view;
const Current = { widget: WidgetView, tasks: TasksView, settings: SettingsView }[view];

createRoot(document.getElementById('root')!).render(
  <AppProvider>
    <Current />
  </AppProvider>,
);
