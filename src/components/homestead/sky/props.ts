import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Small voxel accessories. Each piece is one draw call, plus a luminous shade
// when needed. Units are metres, with the origin on the mounting surface.
export function accessory(key:string){
  const group=new T.Group();
  const wood=0xa66438, oak=0xd99750, dark=0x513528, brass=0xe9ae47, ink=0x29354c;
  const cream=0xffedcb, jade=0x498887, clay=0xc66f46, sky=0x70c9e6, white=0xfffbef;
  const parts:T.BufferGeometry[][]=[[],[]];
  function place(geo:T.BufferGeometry,x:number,y:number,z:number,color:number,angle=0,lit=false){
    const g=geo.index?geo.toNonIndexed():geo;
    g.rotateZ(angle).translate(x,y,z);
    const shade=new T.Color(color),n=g.attributes.position.count;
    const rgb=new Float32Array(n*3);
    for(let j=0;j<n;j++)shade.toArray(rgb,3*j);
    g.setAttribute("color",new T.BufferAttribute(rgb,3));
    parts[Number(lit)].push(g);
  }
  function box(x:number,y:number,z:number,w:number,h:number,d:number,color:number,angle=0,lit=false){
    place(new RoundedBoxGeometry(w,h,d,1,Math.min(w,h,d,.1)*.1),x,y,z,color,angle,lit);
  }
  function disk(x:number,y:number,z:number,r:number,h:number,color:number,top=r,angle=0,lit=false){
    place(new T.CylinderGeometry(top,r,h,12),x,y,z,color,angle,lit);
  }
  function pot(x:number,y:number,z:number,s:number,bloom=0){
    disk(x,y+s*.21,z,.29*s,.42*s,clay,s*.38);
    disk(x,y+s*.44,z,.421*s,.088*s,cream);
    disk(x,y+s*.493,z,.36*s,.02*s,dark);
    for(let j=0;j<6;j++){
      const dx=Math.cos(j*1.047),dz=Math.sin(j*1.047);
      box(x+dx*s*.242,y+s*(j%2?.72:.87),z+dz*s*.2,.29*s,.57*s,.27*s,j%2?0x74a538:0x438047,-dx*.57);
      if(bloom && j%2)box(x+dx*s*.33,y+s*1.08,z+dz*s*.29,s*.234,s*.24,s*.238,bloom);
    }
  }
  switch(key){
    case "core_courtyard_stroll":
      for(const x of [-.95,.95]){
        for(const z of [-.29,.29])box(x,.243,z,.145,.486,.137,dark);
        box(x,.791,-.31,.105,.745,.11,dark);
        box(x,.71,.006,.145,.08,.78,oak);
      }
      for(let j=0;j<4;j++)box(0,.51,-.312+j*.21,2.31,.116,.199,oak);
      for(let j=0;j<2;j++)box(0,.81+j*.242,-.29,2.3,.211,.114,wood);
      box(-.49,.61,.074,.83,.091,.59,jade);
      box(.401,.8,-.07,.593,.478,.194,0xf1b338,-.12);
      break;
    case "decor_shiba_cushion":
      box(0,.075,0,1.15,.15,.946,0xd18050);
      box(0,.133,0,1.05,.079,.87,cream);
      for(const x of [-.49,.49])box(x,.178,0,.148,.162,.88,oak);
      box(0,.175,-.39,1.08,.182,.17,oak);
      box(0,.18,.09,.239,.02,.17,wood);
      for(const x of [-.17,0,.17])disk(x,.18,-.097,.06,.02,wood);
      break;
    case "decor_monstera":
      pot(0,0,0,.617);
      for(const i of [-1,0,1]){
        box(i*.087,.67,0,.03,.649,.035,0x3c7141,-i*.23);
        box(i*.183,.932-Math.abs(i)*.1,i*.09,.224,.382,.184,i?0x669a42:0x3b814c,-i*.55);
      }
      break;
    case "decor_round_rug":
      for(let j=0;j<10;j++)disk(0,.011+j*.002,0,.972-j*.095,.022,[0xbc6448,0xf1c991,0x517f7b,0xffdea1][j%4]);
      break;
    case "decor_floor_lamp":
      disk(0,.046,0,.286,.092,dark);
      disk(0,.109,0,.167,.058,brass);
      disk(0,.78,0,.036,1.42,wood);
      disk(0,1.481,0,.347,.39,0xffd16f,.235,0,true);
      for(const y of [1.282,1.68])disk(0,y,0,y<1.4?.349:.239,.033,brass);
      disk(0,1.722,0,.054,.063,dark);
      break;
    case "decor_dog_bowl":
      box(0,.045,0,.62,.09,.363,oak);
      for(const x of [-.15,.15]){
        disk(x,.135,0,.145,.11,jade,.122);
        disk(x,.193,0,.108,.014,x<0?sky:wood);
      }
      for(let j=0;j<6;j++)box(.15+.055*Math.cos(j),.21,.059*Math.sin(j),.038,.04,.038,dark);
      break;
    case "decor_garden_fountain":
      disk(0,.1,0,.64,.2,0x777c96);
      disk(0,.229,0,.68,.13,0xb6bace);
      disk(0,.302,0,.589,.031,sky);
      disk(0,.537,0,.215,.46,0xd3cdbf,.151);
      disk(0,.773,0,.21,.217,0xc4bdab,.404);
      disk(0,.885,0,.34,.031,sky);
      for(let j=0;j<6;j++){
        const x=.374*Math.cos(j*Math.PI/3),z=.374*Math.sin(j*Math.PI/3);
        box(x,.588,z,.08,.579,.069,0x9adbf1);
        box(x*1.12,.332,z*1.12,.148,.073,.127,white);
      }
      disk(0,.943,0,.084,.223,sky);
      box(0,1.116,0,.12,.109,.11,white);
      break;
    case "decor_flower_rack":
      for(const x of [-.54,.54])box(x,.47,-.186,.089,.94,.07,dark);
      for(let j=0;j<2;j++){
        box(0,.171+j*.529,.12-j*.31,1.29,.082,.37,oak);
        for(let i=-1;i<2;i++)pot(i*.413,.211+j*.529,.12-j*.31,.32,[0xfdab48,0xe9747f,white][(i+1+j)%3]);
      }
      break;
    case "decor_telescope":
      for(const dir of [-1,1])box(.154*dir,.48,0,.059,.98,.052,wood,dir*.32);
      box(0,.48,-.2,.052,.96,.056,wood);
      disk(0,.96,0,.139,.139,ink);
      disk(0,1.14,0,.121,.77,white,.142,-1.14);
      for(const dir of [-1,1])disk(dir*.327,1.14+dir*.15,0,.152,.084,ink,.152,-1.14);
      disk(-.43,.944,0,.063,.17,ink,.062,-1.14);
      disk(.368,1.312,0,.126,.022,sky,.126,-1.14);
      break;
    case "surface_gramophone":
      box(0,.07,0,.323,.14,.289,wood);
      disk(0,.148,0,.134,.022,ink);
      disk(0,.166,0,.047,.015,brass);
      disk(-.106,.247,-.098,.021,.22,brass);
      disk(.023,.342,-.029,.038,.263,brass,.149,-1.12);
      disk(.153,.404,-.029,.161,.025,oak,.166,-1.12);
      disk(.172,.412,-.029,.138,.022,dark,.138,-1.12);
      break;
    case "surface_gold_bank":
      box(0,.136,0,.346,.27,.314,jade);
      box(0,.142,.154,.302,.217,.039,ink);
      box(.016,.136,.181,.095,.103,.029,brass);
      for(const i of [-1,1])box(i*.076,.303,0,.136,.065,.224,brass);
      break;
    case "surface_bonsai":
      box(0,.051,0,.332,.102,.233,0x527480);
      box(-.021,.191,0,.043,.23,.046,wood,-.24);
      for(let i=0;i<3;i++)box(i===1?.099:-.082+i*.046,.234+i*.09,0,.23-i*.035,.081,.186,i%2?0x6ca53b:0x498238);
      break;
    case "surface_coffee_set":
      box(0,.023,0,.373,.046,.224,oak);
      for(const x of [-.081,.081]){
        disk(x,.118,0,.064,.146,x>0?cream:jade,.079);
        disk(x,.191,0,.063,.014,dark);
        box(x*1.98,.123,0,.037,.083,.04,cream);
      }
      break;
    case "surface_mecha_figure":
      for(const side of [-1,1]){
        box(.056*side,.073,0,.084,.146,.114,ink);
        box(.132*side,.205,0,.072,.148,.113,clay,-side*.16);
      }
      box(0,.212,0,.177,.168,.119,0x417aa0);
      box(0,.332,0,.233,.142,.168,white);
      box(0,.335,.089,.164,.048,.018,ink);
      box(0,.339,.101,.096,.026,.019,sky,0,true);
      break;
    case "surface_trophy":
      box(0,.037,0,.222,.074,.2,dark);
      disk(0,.136,0,.043,.142,brass);
      disk(0,.277,0,.043,.208,brass,.137);
      for(const side of [-1,1])box(side*.126,.302,0,.041,.13,.046,brass,-side*.42);
      break;
    case "surface_cat_pillow":
      box(0,.129,0,.356,.237,.239,cream);
      for(const i of [-1,1]){
        box(.116*i,.254,0,.084,.091,.092,oak,i*.13);
        box(i*.068,.153,.125,.024,.031,.021,ink);
      }
      box(0,.108,.134,.041,.022,.023,clay);
      break;
    case "wall_pixel_clock":
      box(0,0,0,.482,.481,.092,wood);
      box(0,0,.051,.399,.397,.033,cream);
      box(-.03,.063,.085,.024,.171,.021,ink,.42);
      box(.06,.018,.084,.149,.022,.023,clay,.29);
      for(let j=0;j<12;j++)box(.166*Math.cos(j*Math.PI/6),.166*Math.sin(j*Math.PI/6),.081,.02,.02,.021,ink);
      break;
    case "wall_photo_grid":
      box(0,0,0,1.18,.843,.07,wood);
      box(0,0,.044,1.115,.785,.044,oak);
      for(let i=-1;i<2;i++)for(const j of [-1,1]){
        box(i*.331,j*.181,.086,.278,.318,.041,white,i*.073);
        box(i*.331,j*.181,.111,.229,.212,.021,i*j===1?sky:jade);
        box(i*.331-.033,j*.181-.062,.136,.152,.082,.022,cream);
        box(i*.331,j*.181+.128,.137,.037,.037,.023,clay);
      }break;
    default:throw new Error("缺少家具模型 "+key);
  }
  parts.forEach((geos,lit)=>{
    if(!geos.length)return;
    const geo=mergeGeometries(geos);
    geos.forEach(g=>g.dispose());
    const mesh=new T.Mesh(geo,new T.MeshStandardMaterial({vertexColors:true,roughness:.82,
      emissive:lit?0xffc263:0,emissiveIntensity:lit?1.2:0}));
    mesh.castShadow=!lit;
    mesh.receiveShadow=true;
    group.add(mesh);
  });
  return group;
}
