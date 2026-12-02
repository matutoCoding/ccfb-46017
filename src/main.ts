import { boot } from './ui/app';
import './styles.css';

const root = document.getElementById('app');
if (!root) throw new Error('缺少 #app 挂载点');

boot(root).catch((err) => {
  root.innerHTML = `<div class="boot"><h2>启动失败</h2><pre>${(err as Error).message}</pre></div>`;
  console.error(err);
});
