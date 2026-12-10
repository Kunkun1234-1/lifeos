import {execFileSync} from 'node:child_process';
import {mkdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const binary=fileURLToPath(new URL('../apps/desktop/native/bin/selection-reader',import.meta.url));
if(process.platform==='darwin'){
  mkdirSync(fileURLToPath(new URL('../apps/desktop/native/bin',import.meta.url)),{recursive:true});
  execFileSync('xcrun',['swiftc','-module-cache-path',join(tmpdir(),'lifeos-swift-module-cache'),'-O',fileURLToPath(new URL('../apps/desktop/native/SelectedText.swift',import.meta.url)),'-framework','AppKit','-framework','ApplicationServices','-o',binary],{stdio:'inherit'});
}
export default binary;
