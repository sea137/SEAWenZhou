/** Read dimensions before Chromium/nativeImage decoding; reject extreme pixel allocations. */
export function comicImageSize(b:Buffer):{width:number;height:number}{
 let width=0,height=0
 if(b.length>=24&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]))){width=b.readUInt32BE(16);height=b.readUInt32BE(20)}
 else if(b.length>=30&&b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP'){
  const format=b.toString('ascii',12,16);if(format==='VP8X'){width=1+b.readUIntLE(24,3);height=1+b.readUIntLE(27,3)}
  else if(format==='VP8 '&&b.length>=30){width=b.readUInt16LE(26)&0x3fff;height=b.readUInt16LE(28)&0x3fff}
  else if(format==='VP8L'&&b[20]===0x2f){width=1+((b[21]|b[22]<<8)&0x3fff);height=1+((b[22]>>6|b[23]<<2|b[24]<<10)&0x3fff)}
 }else if(b.length>=10&&/^GIF8[79]a$/.test(b.toString('ascii',0,6))){width=b.readUInt16LE(6);height=b.readUInt16LE(8)}
 else if(b.length>=26&&b.toString('ascii',0,2)==='BM'){const dib=b.readUInt32LE(14);if(dib===12){width=b.readUInt16LE(18);height=b.readUInt16LE(20)}else if(dib>=40){width=b.readInt32LE(18);height=Math.abs(b.readInt32LE(22))}}
 else if(b[0]===0xff&&b[1]===0xd8){let at=2;while(at+4<b.length){if(b[at++]!==0xff)continue;while(b[at]===0xff)at++;const marker=b[at++];if(marker===0xda||marker===0xd9)break;if(marker===0xd8||(marker>=0xd0&&marker<=0xd7))continue;const length=b.readUInt16BE(at);if(length<2||at+length>b.length)break;if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)&&length>=7){height=b.readUInt16BE(at+3);width=b.readUInt16BE(at+5);break}at+=length}}
 if(width<=0||height<=0||width>50000||height>100000||width*height>48_000_000)throw Error('图片损坏或像素数量超过首版上限（4800万像素）。')
 return{width,height}
}
