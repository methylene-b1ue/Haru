import { createRoot } from 'react-dom/client';
import 'pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css';
import '@fontsource-variable/hahmlet';
import './styles.css';
import { App } from './App.tsx';
import { boot } from './store.ts';
import { setupPush } from './push.ts';

createRoot(document.getElementById('root')!).render(<App />);
if (__DEMO__) void import('./demo.ts').then((d) => d.wire());
void boot().then(setupPush);
