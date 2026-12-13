"""The little traveller. Dimensions follow the proportions of boy-front-idle-test.
One design unit is 1/1340 of the full height. The front of the face is -Y.
Lofted fabric, sculpted hair and the face share the same rigid animation pivots.
"""
from math import pi, sin, cos, copysign
from mathutils import Vector
import blocks as B
from blocks import at, use

UNIT = .0014
PARTS = ('Fringe', 'Eyes', 'Arm', 'Leg', 'Hoodie')
skin, cheek = 'ffac6b', 'f29a66'
fleece, rib, trim = 'f0d9bb', 'dfc2a0', 'fff3de'
sole, shoe = 'e5d1b9', 'fff4df'
denim, cuff = '31354d', '42465f'
canvas, leather, piping = '382e2e', '282327', '514444'
gold = 'ffb311'


def block(x,y,z,w,d,h,c,rounding,rot=0):
    B.b(x,y,z,w,d,h,c,rot,bev=rounding*UNIT)


def surface(rings,c,bevel=0):
    """Closed solid connecting counter-clockwise cross sections, bottom first."""
    n=len(rings[0])
    verts=[point for ring in rings for point in ring]
    faces=[tuple(reversed(range(n)))]
    for j in range(len(rings)-1):
        for i in range(n):
            a=j*n+i
            b=j*n+(i+1)%n
            faces.append((a,b,b+n,a+n))
    faces.append(tuple(range(len(verts)-n,len(verts))))
    B.mesh(verts,faces,c,bev=bevel*UNIT)


def loft(c,sections,power=.63,n=24):
    """Smooth superelliptical sections (z, x, y, width, depth)."""
    def sp(v):
        return copysign(abs(v)**power,v)
    circle=[(sp(cos(i*2*pi/n)),sp(sin(i*2*pi/n))) for i in range(n)]
    surface([[(x+w*a/2,y+d*b/2,z) for a,b in circle] for z,x,y,w,d in sections],c)


def pebble(x,y,z,w,d,h,c,p=.88):
    loft(c,[(z+h/2*sin(a),x,y,w*cos(a)**p,d*cos(a)**p)
            for a in [-1.55,-1.32,-1.02,-.7,-.35,0,.35,.7,1.02,1.32,1.55]],p,16)


def tube(c,path,r,n=12):
    """A swept soft cord with rounded tips. The bend lies in the XZ plane."""
    rings=[]
    for j,k in enumerate(path):
        v=Vector(k)
        tangent=(Vector(path[min(len(path)-1,j+1)])-Vector(path[max(j-1,0)])).normalized()
        u=tangent.cross(Vector((0,1,0))).normalized()
        w=tangent.cross(u)
        rings.append([v+r*(u*cos(i*2*pi/n)+w*sin(i*2*pi/n)) for i in range(n)])
    surface(rings,c)
    for k in (path[0],path[-1]):pebble(*k,2*r,2*r,2*r,c,1)


def lock(c,sections,r=9):
    """Sculpted locks, each section can twist independently around its centre."""
    rings=[]
    for z,x,y,w,d,a in sections:
        rings.append([(x+dx*cos(a)-dy*sin(a), y+dx*sin(a)+dy*cos(a), z)
                      for dx,dy in [(-w/2,-d/2),(w/2,-d/2),(w/2,d/2),(-w/2,d/2)]])
    surface(rings,c,r)


def hair():
    base,mid,high,tip='503129','603c30','714737','7d4f3c'
    # Tapered nape, staggered lower layer and a broad foundation for the crown.
    loft(base,[(788,0,89,289,111),(820,0,93,401,170),(947,0,87,487,228),
               (1082,0,65,517,287),(1160,0,34,415,286)],.48)
    loft(mid,[(996,0,0,476,388),(1104,0,0,522,392),
              (1167,0,0,419,346),(1206,0,0,280,242)],.51)
    for k in (-1,1):
        block(k*207,92,932,119,210,205,'54342b',30,(0,.06*k,.15*k))
        block(k*195,-127,937,65,101,139,base,13,(0,-.025*k,.08*k))
        lock(mid,[(863,k*251,85,76,142,.05*k),
                  (992,k*274,80,87,176,.085*k),
                  (1104,k*237,64,103,185,.1*k)])
        # Temple locks flare over the ears.
        lock(mid,[(943,k*251,-71,109,147,k*.04),
                  (1096,k*265,-75,138,182,k*.03),
                  (1194,k*160,-36,141,166,k*.08)])
        lock(high,[(972,k*286,45,82,127,.015*k),
                   (1075,k*309,30,99,136,.034*k),
                   (1174,k*183,13,152,174,k*.042)])
        lock('674132',[(951,k*236,173,108,133,k*.32),
                       (1074,k*265,155,124,128,k*.31),
                       (1187,k*158,100,135,129,k*.16)])
    for i in range(-2,3):
        lock([base,'56372d',mid,'583529',mid][i+2],[
            (787+14*abs(i)+11*(i%2),i*80,179-i*i*10,96,87,-i*.08),
            (913,i*91,223-i*i*9,119,101,-i*.11),
            (1034,i*79,176-i*i*5,112,113,-i*.06)])
        lock([mid,'6a4438',high,mid,'644033'][i+2],[
            (895+(i%2)*27,i*105,240-i*i*13,113,84,-i*.18),
            (1072+(i%2)*17,i*107,236-i*i*11,119,123,-i*.17),
            (1217-abs(i)*6,i*65,84-i*i*4,95,188,-i*.08)])
    # Broad asymmetrical fringe. Leave the inner corner between the eyes open.
    lock('644034',[(938,207,-143,108,134,.04),(1092,214,-143,157,153,.055),
                   (1217,107,-42,148,174,.04)])
    lock('704634',[(991,157,-180,91,102,.125),(1098,171,-189,135,115,.17),
                   (1223,68,-65,152,145,.01)])
    lock('684133',[(948,-140,-204,111,119,-.04),(1082,-144,-199,166,126,-.06),
                   (1210,-62,-72,149,175,-.05)])
    lock('6f4536',[(952,-53,-206,54,114,-.05),(1079,-48,-208,121,134,-.03),
                   (1221,-59,-70,117,175,0)])
    lock('744938',[(948,-214,-128,96,121,-.16),(1076,-229,-133,127,151,-.17),
                   (1196,-134,-37,135,182,-.09)])
    lock('6c4335',[(939,88,-221,127,135,.009),(1095,79,-222,160,147,0),
                   (1226,-5,-55,163,182,.016)],11)
    # Swept flicks at either temple.
    for k in (-1,1):
        lock(high,[(1012,k*265,-50,71,112,k*.08),
                   (1091,k*296,-36,119,123,k*.1),(1132,k*208,-21,129,131,k*.09)],8)
    # Bent cowlick, defined across YZ as well as from the front.
    lock('704638',[(1182,-10,-11,134,161,0),(1230,36,-14,158,123,-.03),
                   (1260,77,-19,124,108,-.07),(1338,122,-21,92,99,-.06)],8)
    lock(high,[(1173,-77,26,130,173,.05),(1243,-111,13,107,134,.1),
               (1275,-137,4,66,97,.08)],13)
    lock(tip,[(1148,-163,-8,110,130,.24),(1201,-187,-6,115,119,.18),
              (1239,-222,-24,83,86,.12)],11)
    lock('764b39',[(1156,157,43,131,127,.08),(1218,197,49,127,114,.15),
                   (1237,218,44,104,91,.16)],9)


def face(joint):
    joint('Fringe',0,0,812)
    block(0,-22,965,391,334,396,skin,42)
    for k in (-1,1):
        block(k*211,-61,881,88,100,118,skin,31)
        block(k*248,-66,876,18,54,66,cheek,8)
    hair()
    tube('a9522b',[(x,-190,811+.0098*x*x) for x in range(-18,19,3)],4)
    joint('Eyes',0,-190,892)
    for k in (-1,1):
        block(k*87,-190,892,44,11,88,'201615',4)


def hood():
    # Wrap a padded collar from the V opening, over both shoulders and down the back.
    rings=[]
    steps=40
    for j in range(steps+1):
        a=2*pi*j/steps
        openness=min(1,abs(sin(a/2))*2.75)
        rx=145
        ry=139+24*max(0,-cos(a))
        width=17+25*openness
        height=13+48*openness
        z=694+76*openness-31*max(0,-cos(a))
        rings.append([((rx+width*cos(v))*sin(a), -(ry+width*cos(v))*cos(a),
                       z-height*sin(v)) for v in [i*2*pi/16 for i in range(16)]])
    surface(rings,fleece)
    loft('e7d5c2',[(605,0,147,144,78),(628,0,159,242,92),(683,0,151,305,145),
                    (747,0,136,322,137),(775,0,124,292,94)])
    block(0,-79,730,171,92,101,leather,24)
    for k in (-1,1):
        tube(gold,[(k*29,-156,695),(k*30,-161,659),(k*30,-165,598)],10)
        block(k*30,-165,590,26,25,31,'ffca42',6)


def bag():
    block(0,179,552,332,187,306,canvas,47)
    block(0,233,548,314,110,270,leather,29)
    block(0,274,597,303,53,150,canvas,21)
    block(0,303,536,72,26,69,gold,7)
    block(0,318,559,96,25,39,'ffce4b',7)
    for k in (-1,1):
        block(k*154,189,505,40,112,132,canvas,16)
        # Shoulder straps, adjustment loops and waist attachments.
        loft(canvas,[(469,135*k,-33,24,50),(511,130*k,-76,31,49),
                     (564,118*k,-112,45,30),(610,106*k,-129,53,29),
                     (682,98*k,-124,56,42),(712,106*k,-97,57,56),
                     (727,108*k,-50,50,89)],.39)
        block(k*140,50,524,24,208,40,canvas,10,(.14,0,0))
        block(k*108,-147,583,58,21,41,piping,8,(0,-k*.19,0))
        block(k*108,-159,583,39,8,19,leather,3,(0,-k*.19,0))


def outfit():
    loft(fleece,[(416,0,0,264,202),(423,0,0,297,234),(448,0,0,315,251),
                 (490,0,0,316,262),(561,0,0,294,254),(645,0,0,288,244),
                 (692,0,0,275,225),(725,0,0,236,201),(752,0,0,186,173)],.54)
    loft(rib,[(382,0,0,270,201),(388,0,0,289,221),(406,0,0,294,229),
              (426,0,0,295,229),(433,0,0,283,215)],.54)
    loft('f3e3cd',[(421,0,-123,185,33),(431,0,-124,208,44),
                   (453,0,-125,213,47),(504,0,-124,150,43),
                   (528,0,-125,130,38),(534,0,-124,117,31)],.39)
    bag()
    hood()


def arm(k):
    with at((k*134,0,697),(0,-k*.301,0)):
        loft(fleece,[(-244,0,0,118,132),(-229,0,0,143,158),
                     (-210,0,1,152,164),(-172,0,2,144,157),
                     (-87,0,0,126,145),(-24,0,0,109,126),
                     (2,0,0,81,108),(17,0,0,35,61)],.78)
        with at((0,0,-235),(0,k*.15,0)):
            loft(rib,[(-44,0,0,96,105),(-40,0,0,113,124),(-9,0,0,118,128),
                      (5,0,0,111,120),(8,0,0,95,101)],.74)
            # Mittens with tucked fingers and opposable thumbs.
            pebble(0,-4,-72,96,112,105,skin,.79)
            for i in range(3):
                pebble(k*(27-i*24),-32,-93-i*4,43,65,61,skin)
            pebble(-k*41,-31,-73,39,53,67,skin)


def leg(k):
    with at((k*80,0,0)):
        loft(denim,[(135,k*11,0,132,141),(154,k*11,0,151,166),
                    (187,k*10,0,149,164),(262,k*6,0,143,162),
                    (388,-k*7,0,141,164),(430,-k*9,0,132,155)],.5)
        loft(cuff,[(118,k*11,0,135,153),(125,k*11,0,156,176),
                   (158,k*11,0,156,177),(166,k*11,0,150,171),
                   (168,k*11,0,138,158)],.53)
        with at((k*11,-37,0),k*.078):
            loft(sole,[(0,0,0,153,243),(5,0,0,167,254),
                       (32,0,0,169,257),(42,0,0,162,252)],.58)
            loft(shoe,[(38,0,0,151,244),(49,0,-1,154,244),
                       (76,0,0,153,233),(96,0,14,146,203),
                       (111,0,29,137,166),(132,0,38,132,132)],.61)
            for y,z in [(-91,98),(-64,119)]:
                block(0,y,z,95,26,22,'fff9ee',9,(.57,0,0))


def build(joint):
    with at((0,0,0),0,UNIT):
        joint('Hoodie')
        outfit()
        for k,name in [(-1,'Left'),(1,'Right')]:
            joint('Leg'+name,80*k,0,406)
            leg(k)
            joint('Arm'+name,k*134,0,675)
            arm(k)
        face(joint)
