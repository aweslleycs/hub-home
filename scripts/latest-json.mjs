// Gera o latest.json que o atualizador do Hub Home lê na release do GitHub.
// Uso, depois de `npm run build` com TAURI_SIGNING_PRIVATE_KEY definido:
//   node scripts/latest-json.mjs "Notas da versão"
// Sobe junto na release: o instalador (Hub.Home_X_x64-setup.exe), o .sig dele e este latest.json.
import { readFileSync, writeFileSync } from 'node:fs';

const conf = JSON.parse(readFileSync('src-tauri/tauri.conf.json', 'utf8'));
const versao = conf.version;
const pasta = 'src-tauri/target/release/bundle/nsis';
const arquivo = `${conf.productName}_${versao}_x64-setup.exe`;
const assinatura = readFileSync(`${pasta}/${arquivo}.sig`, 'utf8').trim();
// o GitHub troca espaço por ponto no nome do arquivo da release
const nomeRelease = arquivo.replaceAll(' ', '.');
const latest = {
  version: versao,
  notes: process.argv[2] || `Hub Home ${versao}`,
  pub_date: new Date().toISOString(),
  platforms: {
    'windows-x86_64': {
      signature: assinatura,
      url: `https://github.com/aweslleycs/hub-home/releases/download/v${versao}/${nomeRelease}`,
    },
  },
};
writeFileSync(`${pasta}/latest.json`, JSON.stringify(latest, null, 2));
console.log(`${pasta}/latest.json → ${versao}`);
