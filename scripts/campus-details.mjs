import { writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

// Local coordinates are east, height, south (metres). Widths are visual estimates
// from the November field survey, registered to the existing campus model.
const panels = []
const steel = 0x68737a, silver = 0xc3cacc, dark = 0x323b41, bronze = 0x845742
const stone = 0xd6cec0, glass = 0x456579, white = 0xf6f4e8, clay = 0xb4775d

function panel(a,b,c,d,color,ao=242) {
  panels.push([a,b,c,color,ao],[a,c,d,color,ao])
}
function box(x0,x1,y0,y1,z0,z1,color,ao) {
  const a=[x0,y0,z0], b=[x1,y0,z0], c=[x1,y1,z0], d=[x0,y1,z0]
  const e=[x0,y0,z1], f=[x1,y0,z1], g=[x1,y1,z1], h=[x0,y1,z1]
  panel(d,c,b,a,color,ao)
  panel(e,f,g,h,color,ao)
  panel(a,e,h,d,color,ao)
  panel(f,b,c,g,color,ao)
  panel(d,h,g,c,color,ao)
  panel(a,b,f,e,color,ao)
}
function rail(x,y,z,x2,y2,z2,color=steel,width=.09) {
  // A pair of perpendicular ribbons gives thin braces a silhouette from both sides.
  const r=width/2
  const a=[x,y,z], b=[x2,y2,z2]
  const axis=[x2-x,y2-y,z2-z].map(Math.abs)
  const main=axis.indexOf(Math.max(...axis))
  for(let i=0;i<3;i++){
    if(i===main)continue
    const shift=(p,v)=>p.map((s,j)=>i===j?s+v:s)
    panel(shift(a,-r),shift(b,-r),shift(b,r),shift(a,r),color)
  }
}

function library() {
  // 007, 008, 024, 025. Red piers under the overhang, recessed doors, and
  // aluminium returns at the two corners where the inclined sides meet the front.
  for(let x=142;x<=212;x+=7){
    box(x-.34,x+.34,.08,3.19,151.93,152.8,0x9a4231)
    box(x-.4,x+.4,.07,.38,151.86,152.85,steel)
    box(x-.43,x+.43,2.96,3.2,151.82,152.87,bronze)
    if(x===212)break
    const l=x+1.98,r=x+5.02
    box(l,r,.18,2.98,151.33,151.5,glass,150)
    for(const u of [l,x+3.5,r]) box(u-.055,u+.055,.17,3,151.49,151.61,silver)
    box(l,r,2.41,2.52,151.5,151.61,silver)
    for(const u of [x+3.35,x+3.65]) rail(u,.96,151.7,u,1.67,151.7,white,.085)
  }
  for(const s of [-1,1]){
    const side=y=>177+s*(37.75+(y-3.2)*8.25/35.6)
    for(const z of [64,145,148,151,153.5]){
      rail(side(3.2),3.2,z,side(38.8),38.8,z,silver,.26)
    }
    for(let j=0;j<35;j++){
      const y=3.36+j*1.022
      const x=side(y)+s*.48
      box(x-.31,x+.31,y,y+.12,144,153.84,silver)
    }
    const rim=177+s*43
    for(let z=64;z<=151;z+=3)rail(rim,39.08,z,rim,39.98,z,steel)
    for(const h of [39.48,39.96])rail(rim,h,64,rim,h,151,silver,.12)
  }
  // Recessed atrium below the perimeter roof.
  for(let x=155;x<=199;x+=2)box(x-.06,x+.06,36.84,37.14,87,127,steel)
  for(let z=87;z<=127;z+=5)box(154.2,199.8,37.12,37.25,z-.07,z+.07,silver)
  for(const x of [146,160,191,206]){
    for(const z of [165,177]){
      for(const side of [-1,1]){
        for(const off of [-.13,.03,.19]){
          box(x-1.49,x+1.49,.44,.53,z+side*1.51+off-.06,z+side*1.51+off+.06,bronze)
        }
        rail(x+side*.45,.51,z-.41,x+side*1.07,2.84,z,bronze,.11)
        rail(x+side*.45,.51,z+.41,x+side*1.07,2.84,z,bronze,.11)
      }
    }
  }
}

// Photo 005 shows staggered openings and a folded crown. The bridge uses
// deeper bronze fins and sits one storey below the silver screens on the wings.
function screen(from,to,low,high,bays,bridge=false) {
  const front=bridge?238.96:238.25, back=front+.4
  const face=bridge?0x936e58:0xdee0db, reveal=bridge?0x644536:0x879199
  const step=(to-from)/bays, half=bridge?.078:.09
  const crown=high-.12, rise=bridge?.54:.79
  box(back+.12,239.68,low,crown,from,to,glass,183)
  box(front-.04,240.15,low-.3,low,from-.08,to+.08,face)
  box(front-.04,back,crown,high,from-.08,to+.08,face)
  panel([front,high,from],[front,high,to],[239.89,high+rise,to],[239.89,high+rise,from],reveal)
  box(239.85,240.12,high,high+rise,from,to,reveal)
  for(let i=0;i<=bays;i++){
    const z=from+i*step, a=z-half, b=z+half
    panel([front,low,a],[front,low,b],[front,crown,b],[front,crown,a],face)
    for(const u of [a,b]){
      panel([front,low,u],[front,crown,u],[back,crown,u],[back,low,u],reveal)
    }
    panel([front,high+.05,a],[239.89,high+rise+.05,a],[239.89,high+rise+.05,b],[front,high+.05,b],face)
    if(i===bays)break
    const end=z+step-half
    for(let y=low+(i%2?.84:1.68);y<crown-.16;y+=1.68){
      panel([front,y,b],[front,y,end],[front,y+.155,end],[front,y+.155,b],face)
      for(const h of [y,y+.155]){
        panel([front,h,b],[back,h,b],[back,h,end],[front,h,end],reveal)
      }
    }
  }
  for(const z of [from-half,to+half]){
    panel([back,low,z],[back,crown,z],[240.11,crown,z],[240.11,low,z],reveal)
    panel([front,high,z],[239.89,high+rise,z],[240.11,high,z],[240.11,crown,z],face)
  }
}

function plazaFacade() {
  screen(374.1,405.9,8.51,17.82,48,true)
  screen(316,373.75,11.26,19.78,88)
  screen(406.25,464,11.26,19.78,88)
  // The lettering shader selects the name from the position of the return.
  for(const z of [304,476]) box(239.81,239.95,8.23,23.39,z-3.94,z+3.94,stone)
  // Bring both end bays in front of the older, recessed window frames.
  for(const z of [308,464]){
    box(240.51,240.61,10.36,21.3,z,z+8,glass,179)
    for(let i=0;i<=5;i++){
      const u=z+i*1.6
      box(240.43,240.52,10.36,21.3,u-.048,u+.048,dark)
    }
  }
  for(const z of [300,406]){
    for(let j=0;j<17;j++){
      const u=z+.68+j*4.48
      rail(242.56,5.62,u,242.56,21.28,u,silver,.11)
    }
    for(const h of [10.1,14.4,18.7]){
      box(239.85,242.82,h-.28,h+.26,z+.1,z+73.9,stone)
      box(240.3,240.42,h+.26,h+1.16,z+.2,z+73.8,0x74868b)
      rail(240.27,h+1.17,z,240.27,h+1.17,z+74,silver,.1)
      for(let u=z+1;u<z+74;u+=2.25)rail(240.26,h+.25,u,240.26,h+1.21,u,silver,.075)
    }
  }
  // The stair rises by 31 x .16 m. Keep the central stone run unobstructed.
  box(244.8,246.05,4.78,4.96,374,406,stone)
  for(const z of [375,385.7,394.3,405]){
    box(244.91,245.78,4.96,7.91,z-.44,z+.44,stone)
    box(244.83,245.86,7.64,7.91,z-.51,z+.51,steel)
  }
  for(const z of [374.78,405.22]){
    for(const side of [-.2,.2]){
      panel([231,.04,z+side],[244.95,.04,z+side],[244.95,5.67,z+side],[231,.84,z+side],stone)
    }
    panel([231,.84,z-.2],[244.95,5.67,z-.2],[244.95,5.67,z+.2],[231,.84,z+.2],stone)
    rail(231,.89,z,244.95,5.72,z,steel,.11)
  }
  for(const dir of [-1,1]){
    const at=d=>390+dir*d
    const span=(a,b)=>dir>0?[at(a),at(b)]:[at(b),at(a)]
    for(let i=0;i<6;i++){
      const x=232.5+i*1.3, h=.49+i*.64
      box(x,x+1.3,.03,h,...span(15.45,21.8),stone)
      box(x+.08,x+1.29,h,h+.26,...span(15.61,21.68),0x506637)
    }
    // Stairs on the two ends of the raised access gallery (003, 004, 006).
    for(let i=0;i<32;i++){
      const z=85-i*.51, h=(i+1)*5.55/32
      box(235.81,237.35,.04,h,...span(z-.51,z),0x996952)
      box(237.35,240,.04,h,...span(z-.51,z),stone)
    }
    box(235.81,240,5.05,5.55,...span(43,68.68),stone)
    for(const d of [44,56,68])box(237.11,237.8,.1,5.05,...span(d-.35,d+.35),stone)
    const profile=[[85,.04,.92],[68.68,.04,6.61],[68.68,5.05,6.61],[43,5.05,6.61],[43,.04,6.61],[28,.04,1.12]]
    for(let i=1;i<profile.length;i++){
      const [a,l,h]=profile[i-1], [b,m,n]=profile[i]
      if(a===b){
        box(235.46,235.81,.04,5.05,...span(a-.06,a+.06),stone)
        continue
      }
      for(const x of [235.46,235.81]){
        panel([x,l,at(a)],[x,m,at(b)],[x,n,at(b)],[x,h,at(a)],stone)
      }
      panel([235.46,h,at(a)],[235.46,n,at(b)],[235.81,n,at(b)],[235.81,h,at(a)],stone)
      rail(235.6,h+.06,at(a),235.6,n+.06,at(b),steel,.11)
    }
    for(let i=0;i<30;i++){
      const h=(i+1)*5.55/30
      box(235.81,240,.04,h,...span(28+i*.5,28.5+i*.5),stone)
    }
  }
}

function halls() {
  // 003–006, 027–034. Deep brown window jambs, dark transoms and service
  // grilles repeat at the existing column spacing on the two courtyard wings.
  for(const mir of [false,true]){
    const start=mir?257:62
    for(const z of [381.83,463.83]){
      for(const y of [5.94,10.54,15.14]){
        for(let i=0;i<5;i++){
          const x=start+7.6*i
          const a=x+.87, b=x+7.35
          box(a,b,y,y+3.49,z-.29,z-.08,glass,215)
          box(a,a+1.18,y,y+3.49,z-.63,z-.29,bronze,228)
          box(a,b,y+3.4,y+3.52,z-.55,z-.29,bronze)
          box(b-.11,b,y,y+3.49,z-.55,z-.29,bronze)
          for(let j=0;j<5;j++){
            const u=a+1.18+j*(b-a-1.18)/4
            box(u-.047,u+.047,y,y+3.5,z-.44,z-.29,dark)
          }
          box(a+1.18,b,y+2.58,y+2.7,z-.45,z-.29,dark)
          box(a-.03,b,y,y+.11,z-.7,z-.28,stone)
          box(a+.1,a+1.05,y+.24,y+1.06,z-.96,z-.62,0xbfc1b8)
          for(let j=0;j<5;j++) {
            const h=y+.37+j*.134
            rail(a+.22,h,z-1,a+.92,h,z-1,steel,.064)
          }
        }
      }
    }
    for(const z of [299.03,480.97]){
      const s=z<390?-1:1
      const l=mir?250:48, r=mir?309:107
      for(let x=l;x<r;x+=1.46) rail(x,8.2,z,x,21.64,z,steel,.1)
      for(const y of [9.2,12.2,13.47,16.72,17.94,21.56]){
        box(l,r,y,y+.155,z-.24,z+.24,stone)
      }
      const center=mir?245:112, depth=z+s*.06
      box(center-4.7,center+4.7,8.45,21.45,depth-.11,depth+.11,0xb9b4a7)
    }
    for(const z of [382,464]){
      for(let j=0;j<=10;j++){
        const x=start+.5+j*3.7
        const accent=j===5?bronze:stone
        box(x-.36,x+.36,.12,4.36,z-3.14,z-2.45,accent)
        box(x-.4,x+.4,.1,.48,z-3.19,z-2.4,steel)
      }
      for(const x of [start+16.8,start+18.5,start+20.2]){
        box(x,x+1.68,.18,3.38,z-.54,z-.38,glass)
        box(x,x+.07,.18,3.38,z-.65,z-.53,silver)
        rail(x+.23,1.14,z-.7,x+.23,1.94,z-.7,white)
      }
      box(start+16.68,start+21.92,3.37,3.55,z-1.77,z-.36,bronze)
    }
  }
  // Reflect the finished triangles across the square, reversing their winding.
  const first=panels.length
  plazaFacade()
  const reflect=([x,y,z])=>[357-x,y,z]
  for(const [a,b,c,color,ao] of panels.slice(first)){
    panels.push([reflect(a),reflect(c),reflect(b),color,ao])
  }
  for(const z of [352,436]){
    for(const x of [66.6,96]){
      box(x-1.12,x+1.12,.12,.52,z+8,z+15,stone)
      box(x-1,x+1,.52,.62,z+8.1,z+14.9,0x52683b)
      for(let j=0;j<10;j++){
        const u=z+8.36+j*.68
        box(x-.86,x+.86,.62,.91+.17*Math.sin(j*14),u-.35,u+.37,0x547435)
      }
    }
  }
}

function institute() {
  // 011, 014–020, 023. The two end walls are deliberately asymmetric.
  const sand=0xd1b280
  box(373.1,389.9,9.53,18.55,132.06,132.19,glass)
  for(const x of [372.35,389.76])box(x,x+1,9.14,18.96,131.9,133.34,clay)
  for(const h of [9.14,18.26])box(372.35,390.76,h,h+.72,132.14,133.34,clay)
  for(let i=0;i<11;i++){
    const x=373.35+i*1.63
    box(x-.057,x+.057,9.82,18.32,132.16,132.41,dark)
  }
  for(const y of [12.32,13.71,16.68])box(373.24,390.1,y,y+.17,132.17,132.47,dark)
  for(const y of [9.54,14.1]){
    for(const x of [433,436.28,439.56]){
      box(x,x+1.25,y,y+3.45,132,132.14,dark)
      box(x+.15,x+1.1,y+.15,y+3.31,132.14,132.22,glass)
      rail(x,y+2.25,132.27,x+1.25,y+2.25,132.27,silver,.1)
    }
  }
  for(const x of [372.17,431.17]){
    box(x-.24,x+19.22,4.46,4.88,131.4,133.12,sand)
    for(let i=0;i<5;i++)box(x+.24+i*4.54,x+.7+i*4.54,.12,4.48,132.43,132.96,sand)
    for(const z of [61.16,131.29])box(x-.15,x+19.15,19,19.52,z-.13,z+.13,sand)
    for(const u of [x,x+19])box(u-.1,u+.1,19,19.49,61.15,131.33,sand)
  }
  for(const h of [5.09,9.63,14.19]){
    box(391.2,431.14,h,h+1.12,126.5,126.63,0x596467,122)
    for(let x=393;x<431;x+=4)box(x-.09,x+.09,h,h+4.06,126.54,126.78,bronze)
    box(391.2,431.14,h+1.11,h+1.18,126.45,126.77,steel)
  }
  for(let i=0;i<4;i++){
    const x=407.57+1.8*i
    box(x,x+1.74,.2,3.92,70.4,70.7,glass)
    box(x,x+.08,.2,3.92,70.65,70.81,silver)
  }
  box(406.8,415.52,3.92,4.22,70.3,72.44,steel)
  for(const x of [407.05,415.23])box(x-.1,x+.1,.12,3.93,72.04,72.24,silver)
}

function athletics() {
  // 068–070, 077, 085–087. Frame the existing membrane roof and add
  // pitch-side equipment without moving the track or neighbouring courts.
  for(let i=0;i<=12;i++){
    const z=-10+i*8.5
    rail(-188.85,9,z,-188.85,20.12,z,white,.28)
    rail(-189.4,11.4,z,-165.9,11.4,z,silver,.2)
    rail(-187.5,8.96,z,-168,11.4,z,silver,.21)
    for(let j=0;j<8;j++){
      const x=-187.5+j*2.4
      const y=9.1+j*.285
      rail(x,j%2?11.4:y,z,x+2.4,j%2?y+.285:11.4,z,white,.14)
    }
    if(i<12){
      rail(-188.85,20.07,z,-189.12,11.7,z+4.25,silver,.089)
      rail(-188.85,20.07,z,-189.12,11.7,z-4.25,silver,.089)
    }
  }
  for(const z of [-27,98]){
    for(const x of [-156.6,-53.1]){
      box(x-.21,x+.21,.08,21.86,z-.21,z+.21,steel)
      box(x-.47,x+.47,.08,1.46,z-.47,z+.47,silver)
      const dir=x< -100?1:-1
      box(x-.21,x+.21,20.32,22.82,z-2.37,z+2.37,dark)
      for(let i=0;i<6;i++){
        for(let j=0;j<3;j++){
          const h=20.49+j*.78, p=z-2.21+i*.76
          box(x+dir*.31-.065,x+dir*.31+.065,h,h+.59,p,p+.61,0xfff6cb)
        }
      }
    }
  }
  for(const s of [-1,1]){
    const z=35.58+s*52, back=z+2.12*s, x=-104.71
    for(const u of [x-3.66,x+3.66]){
      rail(u,.18,z,u,2.63,z,white,.17)
      rail(u,.18,back,u,2.6,z,white,.11)
      rail(u,.18,z,u,.18,back,white,.12)
    }
    rail(x-3.69,2.63,z,x+3.69,2.63,z,white,.17)
    rail(x-3.69,.2,back,x+3.69,.2,back,white,.1)
    for(let j=-11;j<=11;j++)rail(x+j*.31,.23,back,x+j*.31,2.59,z,silver,.047)
    for(let j=1;j<=6;j++)rail(x-3.6,.22+j*.33,back-j*.292*s,x+3.6,.22+j*.33,back-j*.292*s,silver,.042)
  }
}

library()
halls()
institute()
athletics()

const packed=Buffer.alloc(panels.length*30)
let offset=0
for(const [a,b,c,rgb,ao] of panels){
  for(const [x,h,z] of [a,b,c]){
    packed.writeInt16LE(Math.round(x*24),offset)
    packed.writeInt16LE(Math.round(-z*24),offset+2)
    packed.writeInt16LE(Math.round(h*384),offset+4)
    packed.writeUIntBE(rgb,offset+6,3)
    packed[offset+9]=ao
    offset+=10
  }
}
const destination = new URL('../city-twin/data/atlas/details.pck',import.meta.url)
writeFileSync(destination,gzipSync(packed,{level:9}))
console.log(`${panels.length} detail triangles`)
