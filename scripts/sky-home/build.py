"""Blender 5.2 background entry point. See the project README in this directory."""
import bpy, sys, random, argparse
from pathlib import Path
from mathutils import Vector
from math import radians, atan2
root=Path(__file__).resolve().parents[2]
sys.path.insert(0,str(Path(__file__).parent))
import blocks as B

parser=argparse.ArgumentParser()
parser.add_argument('world',choices=['island','studio','boy'])
parser.add_argument('--compare',type=Path,help='Optional original studio.blend for a paired model render')
parser.add_argument('--width',type=int,default=960)
parser.add_argument('--samples',type=int,default=7)
parser.add_argument('--no-render',action='store_true')
parser.add_argument('--save',action='store_true')
parser.add_argument('--views',nargs='+')
parser.add_argument('--export',action='store_true')
args=parser.parse_args(sys.argv[sys.argv.index('--')+1:])
inside=args.world=='studio'
solo=args.world=='boy'
art=root/'3D归档'/'07_云上家园'
runtime=root/'public'/'models'/'sky-home'
art.mkdir(exist_ok=True,parents=True)
runtime.mkdir(exist_ok=True,parents=True)
random.seed(704 if inside else 99)
B.init()
s=B.scene
if solo:
    import residents
    pivots=residents.build(solo=True)
else:
    pivots=__import__(args.world).build()
objects=B.finish(pivots)
# The web viewer exposes these two walls only when viewed from the inside.
for wall in s.objects:
    if wall.name.startswith(('South','East','Ceiling')):
        wall.hide_render=True
def export_web():
    import occlusion
    from boy import PARTS
    meshes=[obj for obj in s.objects if obj.type=='MESH']
    occlusion.shade([obj for obj in meshes if not obj.name.startswith(PARTS)],inside)
    occlusion.shade([obj for obj in meshes if obj.name.startswith(PARTS)],inside,character=True)
    bpy.ops.export_scene.gltf(filepath=str(runtime/(args.world+'.glb')),export_format='GLB',
        export_apply=True,export_texcoords=False,export_vertex_color='MATERIAL',export_animations=False)

def illumination(name,kind,pos,power,color,radius,target=None):
    lamp=bpy.data.lights.new(name,kind)
    lamp.energy=power
    lamp.color=B.rgb(color)[:3]
    if kind=='SUN':lamp.angle=radians(radius)
    elif kind=='AREA':lamp.size=radius
    else:lamp.shadow_soft_size=radius
    obj=bpy.data.objects.new(name,lamp)
    s.collection.objects.link(obj)
    obj.location=pos
    if target is not None:obj.rotation_euler=(Vector(target)-Vector(pos)).to_track_quat('-Z','Y').to_euler()
    return obj

for p,power,c,radius,target in B.lights:
    illumination('Practical','AREA' if target else 'POINT',p,power,c,radius,target)
if solo:
    illumination('Key','AREA',(-2,-3,4.2),157,'ffead5',3.1,(0,0,1.05))
    illumination('Fill','AREA',(2.4,-2.4,2.4),65,'ffeddf',3.1,(0,0,1.1))
    illumination('Edge','AREA',(-2,1.6,3.2),212,'ffd190',2.3,(0,0,1.1))
    illumination('Lift','AREA',(0,-2.3,.8),9,'ffdfc5',1.75,(0,0,.97))
    bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.002))
    floor=bpy.context.object
    floor.name="Backdrop"
    mat=bpy.data.materials.new("Backdrop")
    mat.diffuse_color=B.rgb('f1efeb')
    floor.data.materials.append(mat)
    # Curved sweep for the low frontal camera.
    sections=[(-10,0),(2,0)]+[(2+2*B.sin(i*B.pi/40),2-2*B.cos(i*B.pi/40)) for i in range(1,21)]+[(4,10)]
    floor.data.clear_geometry()
    floor.data.from_pydata([(x,y,z) for y,z in sections for x in (-12,12)],[],
                           [(j,j+1,j+3,j+2) for j in range(0,2*len(sections)-2,2)])
    for p in floor.data.polygons: p.use_smooth=True
    if args.compare:
        from boy import PARTS
        from mathutils import Matrix
        with bpy.data.libraries.load(str(args.compare),link=False) as (library,loaded):
            loaded.objects=[name for name in library.objects if name.startswith(PARTS)]
        for ob in s.objects:
            if ob.name.startswith(PARTS):
                ob.location+=Vector((.72,.35,0))
        for ob in loaded.objects:
            s.collection.objects.link(ob)
            ob.location=Vector((-.72,-.35,0))+Matrix.Rotation(-.79,3,'Z') @ (ob.location-Vector((3.92,4.65,0)))
            ob.rotation_euler.z=-.79
elif inside:
    illumination('Bay','AREA',(12,11.43,3),210,'b6dfff',3,(12,7,0))
    illumination('Patio','AREA',(15.72,2,5.52),480,'fff1df',5,(10,3,0))
    illumination('Sun','SUN',(-9,-4,5),5.55,'ffd490',2,(0,0,0))
    illumination('Skylight','AREA',(.4,6.6,3.17),185,'abcbff',4,(4,6,1))
    illumination('Bounce','AREA',(5,1,2.2),74,'ffdcbb',3.7,(3.55,5,1.17))
    illumination('Softbox','AREA',(6,2,6),170,'ffd5b6',6,(3,8,0))
else:
    illumination('Sun','SUN',(11,-5,10),5.25,'ffdba0',7,(0,0,0))
    illumination('West','AREA',(-16,-6,15),970,'ffe0c3',10,(-3,0,0))
    illumination('Rim','AREA',(5,12,10),3000,'9bc7ff',9,(0,0,1))

s.world=bpy.data.worlds.new('Twilight')
s.world.use_nodes=True
nt=s.world.node_tree
bg=nt.nodes.get('Background')
bg.inputs[0].default_value=B.rgb('bfcaff' if inside else 'bacdff')
bg.inputs[1].default_value=.38 if inside else .52
view=nt.nodes.new('ShaderNodeBackground')
coord=nt.nodes.new('ShaderNodeTexCoord')
sep=nt.nodes.new('ShaderNodeSeparateXYZ')
ramp=nt.nodes.new('ShaderNodeValToRGB')
col=ramp.color_ramp
col.elements.remove(col.elements[-1])
for i,(position,c) in enumerate([(0,'242c49'),(.62,'384467'),(1,'161e34')] if inside else [(0,'accfff'),(.38,'699bf7'),(.82,'365eb4'),(1,'25498f')]):
    stop=col.elements.new(position) if i else col.elements[0]
    stop.color=B.rgb(c)
nt.links.new(coord.outputs['Window'],sep.inputs[0])
nt.links.new(sep.outputs['Y'],ramp.inputs[0])
nt.links.new(ramp.outputs[0],view.inputs[0])
view.inputs[1].default_value=1.08 if inside else 1.35
mix=nt.nodes.new('ShaderNodeMixShader')
lightpath=nt.nodes.new('ShaderNodeLightPath')
nt.links.new(lightpath.outputs['Is Camera Ray'],mix.inputs[0])
nt.links.new(bg.outputs[0],mix.inputs[1])
nt.links.new(view.outputs[0],mix.inputs[2])
nt.links.new(mix.outputs[0],nt.nodes.get('World Output').inputs[0])
s.render.engine='CYCLES'
s.cycles.samples=args.samples
s.cycles.use_denoising=True
s.cycles.max_bounces=5
s.cycles.diffuse_bounces=3
s.cycles.sample_clamp_indirect=4
s.cycles.use_adaptive_sampling=True
s.cycles.adaptive_threshold=.035
s.render.image_settings.file_format='PNG'
s.render.resolution_percentage=100
s.render.resolution_x=args.width
s.view_settings.view_transform='AgX'
s.view_settings.look='AgX - Medium High Contrast'
s.render.film_transparent=False
s.render.use_compositing=True
comp=bpy.data.node_groups.new('Lantern glow','CompositorNodeTree')
s.compositing_node_group=comp
comp.interface.new_socket(name='Image',in_out='OUTPUT',socket_type='NodeSocketColor')
render=comp.nodes.new('CompositorNodeRLayers')
glare=comp.nodes.new('CompositorNodeGlare')
glare.inputs['Type'].default_value='Fog Glow'
glare.inputs['Size'].default_value=.56
glare.inputs['Threshold'].default_value=1.26
glare.inputs['Strength'].default_value=1.43
out=comp.nodes.new('NodeGroupOutput')
comp.links.new(render.outputs[0],glare.inputs[0])
comp.links.new(glare.outputs[0],out.inputs[0])
render.location=(-400,0)
out.location=(285,0)

# Position, aim, orthographic width (negative for focal length), aspect ratio.
angles={
    'boy':((2.45,-5,2.32),(0,0,.953),2.29,.846),
    'front':((0,-6,1.26),(0,0,.95),2.21,.78),
    'back':((3,5,2.21),(0,0,.94),2.3,.83),
    'compare':((2.45,-5,2.32),(0,0,.94),3.23,1.4),
    'portrait':((6.91,3.31,1.84),(3.92,4.65,.942),-45,1.14),
    'island':((-32,-46,20),(0,0,-1.36),-58,1.31),
    'lookout':((1,-19,9),(8.7,1,2.34),-52,1.6),
    'studio':((26,-20,21),(8,4,1.49),24.6,1.24),
    'inside':((5.92,-2.13,2.2),(7.45,6.5,1.11),-17.5,1.94),
    'puppy':((4.1,.33,1.61),(1.32,1.93,1.04),-64,1.61),
    'desk':((7.84,5.56,2.29),(3.8,11,1.7),-38,1.6),
}
cameras={}
for name in (['boy','front','back','compare'] if solo else ['studio','inside','desk','puppy','portrait'] if inside else ['island','lookout']):
    eye,aim,width,ratio=angles[name]
    cam=bpy.data.cameras.new(name)
    obj=bpy.data.objects.new(name,cam)
    s.collection.objects.link(obj)
    obj.location=eye
    obj.rotation_euler=(Vector(aim)-obj.location).to_track_quat('-Z','Y').to_euler()
    if width>0:cam.type='ORTHO';cam.ortho_scale=width
    else:cam.lens=-width
    if name in ('inside','puppy','desk','portrait'):
        cam.dof.use_dof=True
        cam.dof.focus_distance=(Vector(aim)-obj.location).length if name!='inside' else 6.98
        cam.dof.aperture_fstop=1.1 if name!='puppy' else 2.5
    cameras[name]=obj

def select(name):
    s.camera=cameras[name]
    if solo:
        eye=angles[name][0]
        floor.rotation_euler.z=atan2(eye[0],-eye[1])
    s.render.resolution_y=round(args.width/angles[name][3])
    s.render.filepath=str(art/(name+'.png'))
select(args.world)
if args.save:
    bpy.context.preferences.filepaths.save_version=0
    for area in bpy.context.screen.areas:
        if area.type=='VIEW_3D':
            area.spaces.active.region_3d.view_perspective='CAMERA'
            area.spaces.active.shading.color_type='VERTEX'
            area.spaces.active.overlay.show_overlays=False
    bpy.ops.wm.save_as_mainfile(filepath=str(art/(args.world+'.blend')),compress=True)
for view in ([] if args.no_render else args.views or [args.world]):
    select(view)
    bpy.ops.render.render(write_still=True)

if args.export:
    if args.compare: parser.error('--compare renders only, omit --export')
    if solo: bpy.data.objects.remove(floor,do_unlink=True)
    export_web()
