"""Metric, Z-up building blocks. Objects are batched by component, with editable bevels."""
import math
from contextlib import contextmanager
from functools import lru_cache
from random import choice, uniform as rand, random, randint
import bpy
from mathutils import Euler, Matrix, Vector

pi = math.pi
sin, cos, atan = math.sin, math.cos, math.atan
V = Vector
I = Matrix.Identity(4)
groups = {}
frame = I
part = 'Garden'
lights = []
mats = {}
wood, honey, oak, toast = '68402e','d58a47','9d5731','492b25'
iron, brass, white = '263043','e9ab47','fff1ce'
green = ['a9c434','89b635','72a039','578e34']
leaves = ['32673d','42782b','6c9929','86af24','9abd28','b5cd32']
stone = ['636077','797487','67677e','8a8796','5c5d76','74738b','898090']
books = ['39506a','c6894b','566d85','ede0c0','b95736','a4b1af','dfb961','406c70','624138']

def rgb(c):
    return tuple(((int(c[i:i+2],16)/255+.055)/1.055)**2.4 for i in (0,2,4)) + (1,)

def init():
    global scene
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    for name, color, power, rough in [
        ('Clay',None,0,.75),('Copper',None,0,.38),('Pond',None,0,.22),
        ('Lantern','ffb643',9,.4), ('Window','ffae46',4.5,.42),
        ('Sunbeam','ffcb75',14,.42), ('LED','83ccff',2.7,.35), ('Vista',None,1,.85)
    ]:
        mat = bpy.data.materials.new(name)
        mat.use_nodes = True
        t = mat.node_tree
        p = t.nodes.get('Principled BSDF')
        p.inputs['Roughness'].default_value = rough
        if name=='Copper': p.inputs['Metallic'].default_value=.36
        if color:
            p.inputs['Base Color'].default_value=rgb(color)
            p.inputs['Emission Color'].default_value=rgb(color)
        else:
            v = t.nodes.new('ShaderNodeVertexColor')
            v.layer_name='Pigment'
            v.location=(-500,250)
            t.links.new(v.outputs[0],p.inputs['Base Color'])
            if power: t.links.new(v.outputs[0],p.inputs['Emission Color'])
        p.inputs['Emission Strength'].default_value=power
        mats[name]=mat
    scene.unit_settings.system='METRIC'

def use(name):
    global part
    part=name

def rotation(r):
    if isinstance(r,Matrix): return r.to_4x4()
    return Euler((0,0,r) if isinstance(r,(float,int)) else r).to_matrix().to_4x4()

@contextmanager
def at(pos, yaw=0, scale=1):
    global frame
    original=frame
    frame=frame @ Matrix.Translation(pos) @ rotation(yaw) @ Matrix.Scale(scale,4)
    try: yield
    finally: frame=original

def mesh(points,faces,c,style='Clay',bev=.016):
    key=(part,bev)
    v,f,col,styles=groups.setdefault(key,([],[],[],[]))
    offset=len(v)
    v.extend(frame @ V(p) for p in points)
    f.extend(tuple(i+offset for i in face) for face in faces)
    col.extend([rgb(c)]*len(faces))
    styles.extend([style]*len(faces))

faces6=((0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7))
corners=[(x,y,z) for z in (-1,1) for x,y in [(-1,-1),(1,-1),(1,1),(-1,1)]]

def b(x,y,z,w,d,h,c,r=0,m='Clay',bev=.016):
    with at((x,y,z),r):
        mesh([(i*w/2,j*d/2,k*h/2) for i,j,k in corners],faces6,c,m,bev)

def cyl(x,y,z,r,h,c,rot=0,n=12,m='Clay',top=None):
    with at((x,y,z),rot):
        pts=[(rad*cos(i*2*pi/n),rad*sin(i*2*pi/n),k*h/2)
             for k,rad in [(-1,r),(1,r if top is None else top)] for i in range(n)]
        faces=[tuple(reversed(range(n))),tuple(range(n,2*n))]
        faces += [(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)]
        mesh(pts,faces,c,m,.006)

def beam(a,end,w,c,d=None,m='Clay'):
    diff = V(end)-V(a)
    b(*((V(a)+V(end))*.5),w,d or w,diff.length,c,
      diff.to_track_quat('Z','Y').to_matrix(),m)

def light(pos,power,c='ffac51',size=.3,aim=None):
    lights.append((frame @ V(pos),power,c,size,frame @ V(aim) if aim else None))

def finish(pivots):
    objs={}
    for (name,bevel),(v,f,colors,materials) in groups.items():
        data=bpy.data.meshes.new(name)
        pivot=V(pivots.get(name,(0,0,0)))
        data.from_pydata([p-pivot for p in v],[],f)
        obj=bpy.data.objects.new(name,data)
        scene.collection.objects.link(obj)
        obj.location=pivot
        objs[name]=obj
        attr=data.color_attributes.new(name="Pigment",type="BYTE_COLOR",domain="CORNER")
        unique=list(dict.fromkeys(materials))
        for style in unique: data.materials.append(mats[style])
        for face,color,style in zip(data.polygons,colors,materials):
            face.material_index=unique.index(style)
            for i in face.loop_indices: attr.data[i].color=color
        if bevel:
            mod=obj.modifiers.new('Edge glints','BEVEL')
            mod.width=bevel
            mod.segments=1
            mod.use_clamp_overlap=False
            mod.harden_normals=True
            mod.width=min(bevel,min((data.vertices[a].co-data.vertices[b].co).length
                                    for a,b in (edge.vertices for edge in data.edges))*.36)
        if name.startswith(('Hoodie','Fringe','Eyes','Leg','Arm')):
            for polygon in data.polygons:
                polygon.use_smooth=True
            if bevel:
                mod.segments=4
                mod.limit_method='ANGLE'
                mod.angle_limit=.24
                mod.width=bevel
                obj.modifiers.new('Broad planes','WEIGHTED_NORMAL').keep_sharp=True
        if name.startswith('Landscape'): obj.visible_shadow=False
    return objs

def lamp(x,y,z,s=1):
    with at((x,y,z),0,s):
        b(0,0,.075,.78,.78,.15,toast)
        b(0,0,.19,.61,.61,.12,'ae682c')
        b(0,0,.54,.56,.56,.61,white,m='Lantern')
        light((0,0,.97),121*s*s,'ffac33',s*.45)

def tree(x,y,z,s):
    with at((x,y,z),0,s):
        b(0,0,1.9,.67,.68,3.8,wood)
        b(-.08,.04,.39,.85,.79,.78,wood)
        for sign in (-1,1):
            b(sign*.53,0,2.4+sign*.25,1.08,.42,.47,'734022')
            b(sign*.91,0,2.94+sign*.25,.43,.43,1.18,'734022')
        for i in range(3):
            for j in range(3):
                x0,y0=(i-1)*1.28,(j-1)*1.15
                z0=3.95+rand(-.32,.32)
                b(x0,y0,z0,rand(1.36,1.89),rand(1.3,1.84),rand(1.3,1.9),choice(leaves[1:4]))
        for i,j in [(-1,0),(1,0),(0,-1),(0,1),(0,0)]:
            b(i*1.16+rand(-.28,.28),j*1.04,4.94+rand(-.25,.33),1.63,1.56,1.2,choice(leaves[3:]))
        b(.18,.2,5.77,1.53,1.42,.88,leaves[5])
        for i in range(6):
            a=i*pi/3
            b(2.03*cos(a),1.86*sin(a),rand(3.74,4.61),.84,.79,.83,choice(leaves[2:]))

def shrub(x,y,z,s=1,flower=False):
    with at((x,y,z),0,s):
        for dx,dy,h in [(-.32,.04,.42),(.02,.11,.67),(.39,.03,.4),(.03,-.24,.36)]:
            b(dx,dy,h/2,.47,.44,h,choice(green))
        if flower:
            for dx,dy in [(-.23,-.03),(.13,.14),(.2,-.19)]:
                h=rand(.62,.94)
                b(dx,dy,h-.17,.05,.05,.39,'478733')
                b(dx,dy,h,.2,.19,.16,choice(['ffb733','ff7456','fff6d9']))

def planter(x,y,z,s=1,large=False):
    with at((x,y,z),0,s):
        b(0,0,.32,.66,.66,.64,'d7baa1')
        b(0,0,.62,.76,.76,.14,'f8e0bf')
        b(0,0,.695,.62,.62,.024,toast)
        if large: tree(0,0,.7,.355)
        else: shrub(0,0,.68,.68,True)

def cloud(x,y,z,s):
    with at((x,y,z),0,s):
        for dx,dy,h,w in [(-1,0,.51,1.4),(.02,.05,1.18,1.25),(1,.18,.67,.88),(.02,-.47,.58,1.08)]:
            b(dx,dy,h/2+dx*.01,w,1.03,h,'fffbff')
