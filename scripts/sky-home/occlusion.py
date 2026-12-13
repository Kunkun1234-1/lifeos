"""Short, deterministic contact shadows in GLB vertex colours only."""
from math import sqrt, sin, cos
from mathutils import Vector
from mathutils.bvhtree import BVHTree

def shade(objects, indoor, character=False):
    if not objects:return
    vertices, faces = [], []
    for obj in objects:
        if obj.name.startswith(('Clouds','Landscape','Eyes')): continue
        offset=len(vertices)
        vertices.extend(p.co+obj.location for p in obj.data.vertices)
        faces.extend([i+offset for i in face.vertices] for face in obj.data.polygons)
    bvh=BVHTree.FromPolygons(vertices,faces)
    n=16
    hemisphere=[]
    for i in range(n):
        r=sqrt((i+.5)/n)
        hemisphere.append(Vector((cos(i*2.4)*r,sin(i*2.4)*r,sqrt(1-r*r))))
    reach=.115 if character else (.61 if indoor else 1.46)
    for obj in objects:
        if obj.name.startswith(('Landscape','Clouds','Eyes')):continue
        data=obj.data
        pigment=data.color_attributes['Pigment'].data
        for face in data.polygons:
            if data.materials[face.material_index].name not in ('Clay','Copper','Pond'):continue
            turn=face.normal.to_track_quat('Z','Y')
            directions=[turn@d for d in hemisphere]
            for loop in face.loop_indices:
                pt=data.vertices[data.loops[loop].vertex_index].co
                origin=pt.lerp(face.center,.125)+obj.location+face.normal*(.003 if character else .016)
                amount=0
                for d in directions:
                    hit=bvh.ray_cast(origin,d,reach)[3]
                    if hit!=None:amount+=1-hit/reach
                r,g,b,_=pigment[loop].color
                strength=1-(.74 if character else (.48 if indoor else .76))*amount/n
                pigment[loop].color=(r*strength,g*strength,b*(strength*.84+.16),1)
