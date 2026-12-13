"""Rigid parts with local pivots shared between the Blender scene and web player."""
from blocks import *
import blocks
import boy

def build(solo=False):
    pivots={}
    def joint(name,x=0,y=0,z=0):
        use(name)
        pivots[name]=tuple(blocks.frame @ V((x,y,z)))
    with at((0,0,0) if solo else (3.92,4.65,0),0 if solo else .79):
        boy.build(joint)
    if solo: return pivots

    ink='19161e'
    ivory='fff6e9'
    orange='e98929'
    with at((1.344,1.897,.711),.41,1.26):
        joint('Biscuit')
        b(0,.026,.147,.348,.562,.265,orange,bev=.054)
        b(0,.084,.068,.328,.532,.126,ivory,bev=.044)
        b(0,-.159,.129,.366,.218,.224,ivory,bev=.044)
        for k in [-1,1]:
            b(k*.14,-.269,.062,.129,.232,.117,ivory,bev=.037)
            b(k*.152,.183,.081,.134,.258,.166,orange,bev=.043)
        joint('Ears',0,-.163,.208)
        b(0,-.227,.289,.39,.329,.308,orange,bev=.054)
        b(0,-.347,.202,.397,.166,.133,ivory,bev=.032)
        b(0,-.389,.23,.167,.157,.126,ivory,bev=.037)
        b(0,-.474,.261,.074,.037,.061,ink,bev=.014)
        b(0,-.386,.367,.068,.031,.148,ivory)
        for k in [-1,1]:
            b(k*.105,-.394,.321,.044,.023,.061,ink,bev=.006)
            b(k*.103,-.407,.338,.012,.005,.012,ivory,bev=.001)
            with at((.131*k,-.204,.46),(0,.235*k,0)):
                b(0,0,0,.111,.126,.197,orange)
                b(0,-.065,0,.061,.026,.114,'f3a080')
                b(0,0,.096,.075,.109,.037,orange)
        joint('Wag',0,.28,.172)
        b(0,.356,.218,.141,.163,.123,ivory,(.42,0,0),bev=.032)
    return pivots
