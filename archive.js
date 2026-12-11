// A4 PDF: JPEG images embedded directly, no external service.
export function layout(items) {
 const pages=[]; let page=[], heights=[0,0,0]; const w=60, gap=4, max=277;
 for(const item of items){if(!(item.width>0&&item.height>0))throw Error('Geçersiz görsel');
 let width=Math.min(w,max*item.width/item.height),height=width*item.height/item.width;
 let col=heights.indexOf(Math.min(...heights));
 if(heights[col]+height>max+1e-8){pages.push(page);page=[];heights=[0,0,0];col=0;}
 page.push({...item,x:10+col*(w+gap)+(w-width)/2,y:10+heights[col],w:width,h:height});heights[col]+=height+gap;
 } if(page.length)pages.push(page);return pages;
}
export function pdf(pages){
 const enc=new TextEncoder(), parts=[], offsets=[0];let pos=0;const put=v=>{const b=typeof v==='string'?enc.encode(v):v;parts.push(b);pos+=b.length;};
 const obj=(id,head,bytes)=>{offsets[id]=pos;put(`${id} 0 obj\n${head}`);if(bytes){put('\nstream\n');put(bytes);put('\nendstream');}put('\nendobj\n');};
 put('%PDF-1.4\n');let id=3;const kids=[];const pt=n=>(n*72/25.4).toFixed(3);
 for(const page of pages){const p=id++,c=id++;kids.push(`${p} 0 R`);let resources='',commands='';for(const [i,r] of page.entries()){const n=id++;resources+=` /I${i} ${n} 0 R`;obj(n,`<< /Type /XObject /Subtype /Image /Width ${r.width} /Height ${r.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${r.bytes.length} >>`,r.bytes);commands+=`q ${pt(r.w)} 0 0 ${pt(r.h)} ${pt(r.x)} ${pt(297-r.y-r.h)} cm /I${i} Do Q\n`;}
 const b=enc.encode(commands);obj(c,`<< /Length ${b.length} >>`,b);obj(p,`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pt(210)} ${pt(297)}] /Resources << /XObject <<${resources} >> >> /Contents ${c} 0 R >>`);}
 obj(1,'<< /Type /Catalog /Pages 2 0 R >>');obj(2,`<< /Type /Pages /Count ${kids.length} /Kids [${kids.join(' ')}] >>`);const start=pos;put(`xref\n0 ${id}\n0000000000 65535 f \n`);for(let i=1;i<id;i++)put(`${String(offsets[i]).padStart(10,'0')} 00000 n \n`);put(`trailer\n<< /Size ${id} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);return new Blob(parts,{type:'application/pdf'});
}
