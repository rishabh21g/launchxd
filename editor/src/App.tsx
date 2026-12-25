import { useServer } from './editor/api';
import { Editor } from './editor/Editor';
import { Start } from './editor/Start';

export function App() {
  const server = useServer();
  if (!server) return <p className="grid h-dvh place-items-center text-sm text-muted-foreground">Connecting</p>;
  // a new folder is a new page: nothing of the last film carries over
  return server.mode === 'start' ? <Start server={server} /> : <Editor key={server.root} server={server} />;
}
