import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
const licenses = ['vue/LICENSE','vuetify/LICENSE.md'].map(name=>readFileSync('node_modules/'+name,'utf8')).join('\n');
await build({
  entryPoints:['pager.js'], bundle:true, minify:true, format:'iife', target:'es2021',
  outfile:'../public/js/vuetify-pagination.js', loader:{'.css':'empty'},
  banner:{js:'/*! Built with npm run build in ui/.\n'+licenses+'\n*/'},
  legalComments:'eof',
  define:{'process.env.NODE_ENV':'"production"',__VUE_OPTIONS_API__:'true',__VUE_PROD_DEVTOOLS__:'false',__VUE_PROD_HYDRATION_MISMATCH_DETAILS__:'false'}
});
