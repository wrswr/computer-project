"""Model keyed motherboard power connectors for studio and game viewing."""
from pathlib import Path
from math import radians
import sys

import bpy

OUT = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0,str(OUT.parent/"cooling-power"))
from make_assets import box, empty, legend, material, mesh, nickel, rubber, shot, tubes


header_polymer = material("Glass-filled socket nylon",(.038,.045,.052),.03,.45,.17)
plug_polymer = material("Soft-black cable housing",(.027,.032,.037),.06,.46,.17)
tab_polymer = material("Spring latch polymer",(.058,.067,.080),.04,.42,.15)
cable = material("Charcoal wire insulation",(.023,.028,.034),.07,.56,.13)
fr4 = material("Deep green board solder mask",(.023,.094,.069),.13,.41,.15)
pad = material("Gold solder pads",(.62,.39,.135),.8,.27)

PITCH = .42
# Authored teaching profiles. A matching header and plug use the same pattern.
# These are not part-number-specific key, wiring or compatibility data.
ATX_KEYS = (".x.xx.x..x.x","x..x..x.xx.x")
EPS_KEYS = ("xx..","..xx")


def outline(size, keyed):
    a = size/2
    cut = a*.59 if keyed else a*.025
    return [(-a+cut,-a),(a-cut,-a),(a,-a+cut),(a,a-cut),
            (a-cut,a),(-a+cut,a),(-a,a-cut),(-a,-a+cut)]


def bore(name, pos, outer, inner, depth, keyed, mat, group, root, keyed_outer=False):
    coords = []
    for size,z,k in ((outer,-depth/2,keyed and keyed_outer),(outer,depth/2,keyed and keyed_outer),
                     (inner,depth/2,keyed),(inner,-depth/2,keyed)):
        coords += [(x,y,z) for x,y in outline(size,k)]
    faces = [(i+8*b,(i+1)%8+8*b,(i+1)%8+8*((b+1)%4),i+8*((b+1)%4))
             for b in range(4) for i in range(8)]
    obj = mesh(name,coords,faces,mat,group,root)
    obj.location = pos


def add_header(group,root,keys,lod):
    cols = len(keys[0])
    width = (cols-1)*PITCH+.48
    box("Header base",(0,0,.079),(width,.924,.158),header_polymer,group,root,.031)
    for row,line in enumerate(keys):
        for col,key in enumerate(line):
            x = (col-(cols-1)/2)*PITCH
            y = (row-.5)*PITCH
            bore("Keyed header cell",(x,y,.397),PITCH,.355,.485,key=="x",header_polymer,group,root)
            box("Board terminal post",(x,y,.35),(.072,.072,.40),nickel,group,root,0 if lod else .012)
            if not lod:
                box("Solder land",(x,y,-.021),(.195,.171,.012),pad,group,root,.012)
    for side in (-1,1):
        box("Continuous header rim",(0,side*.443,.359),(width,.055,.58),header_polymer,group,root,.015)
        box("Header locating ear",(side*(width/2-.072),0,.237),(.144,.87,.304),header_polymer,group,root,.024)
    hooks = [0] if cols==12 else [-PITCH,PITCH]
    for x in hooks:
        box("Header latch ramp",(x,-.491,.438),(.292,.150,.155),tab_polymer,group,root,.033)


def add_plug(group,root,keys,first,count,is_aux,lod):
    total = len(keys[0])
    pitch = PITCH
    center = (first+(count-1)/2-(total-1)/2)*pitch
    # The plug's pivot is its mating-face center. Plugs share a neutral axis.
    if lod:
        pos = (center,0,.427)
    elif total==12:
        pos = (center,.99,1.49)
    else:
        pos = (center*(1.48 if is_aux else 1.33),.86+(is_aux*.12),1.22+(is_aux*.08))
    group_id = "aux" if is_aux else "main"
    plug = empty("plug_"+group_id,group,pos,root)
    if not lod:
        plug.rotation_euler.x = radians(-111 if not is_aux else -103)
    width = count*pitch-.036
    for row in range(2):
        for i in range(count):
            x = (i-(count-1)/2)*pitch
            y = (row-.5)*pitch
            keyed = keys[row][first+i]=="x"
            bore("Shaped plug nose",(x,y,.192),.318,.218,.385,keyed,plug_polymer,group,plug,True)
            # Two lip surfaces keep the receptacle visibly hollow from the mating face.
            for side in (-1,1):
                box("Recessed crimp lip",(x+side*.087,y,.172),(.058,.137,.148),
                    nickel,group,plug,0 if lod else .012)
            if not lod:
                route = [(x,y,.82),(x,y,.98),(x*1.005,y*.95,1.13),
                         (x*.98+.09,y*.84,1.31),(x*.94+.18,y*.78,1.54)]
                tubes("Individual insulated conductor",[route],.068,cable,group,plug)
    for side in (-1,1):
        box("Receptacle grip flank",(0,side*.405,.601),(width,.112,.60),plug_polymer,group,plug,.044)
        box("Receptacle end cap",(side*(width/2-.046),0,.601),(.092,.82,.60),plug_polymer,group,plug,.033)
    box("Rear strain relief",(0,0,.856),(width,.787,.118),plug_polymer,group,plug,.027)
    if lod:
        # Keep both rows readable, with short ends for the existing cable mesh.
        ends = [[(x,y,.90),(x,y,1.10),(x*.98,y*.95,1.31)]
                for x in [(i-(count-1)/2)*pitch for i in range(count)] for y in (-.21,.21)]
        tubes("Harness exit stubs",ends,.143,cable,group,plug,True)
    else:
        for i in range(count*2-1):
            x = (i-(count*2-2)/2)*.209
            box("Molded grip rib",(x,-.468,.658),(.066,.039,.31),tab_polymer,group,plug,.012)
        if count==2:
            side = -1 if is_aux else 1
            box("EPS interlock rail",(side*(width/2+.027),.25,.61),(.092,.19,.412),
                tab_polymer,group,plug,.012)
    # Only the latch geometry is authored under this pivot. It follows the plug in the source.
    latch = empty("latch_"+group_id,group,(0,-.446,.79),plug)
    beam = box("Flexible latch beam",(0,-.063,-.265),(.335,.086,.57),tab_polymer,group,latch,.024)
    beam.rotation_euler.x = radians(-8)
    box("Latch catch tooth",(0,-.046,-.523),(.278,.136,.121),tab_polymer,group,latch,.021)
    box("Thumb release pad",(0,-.137,.097),(.41,.13,.242),tab_polymer,group,latch,.025)
    if not lod:
        for i in range(3):
            box("Thumb release rib",(0,-.209,.033+i*.061),(.333,.020,.022),
                header_polymer,group,latch,.005)


def build(group,lod,keys):
    total = len(keys[0])
    root = empty("Board connector mounting frame",group)
    add_header(group,root,keys,lod)
    if total==12:
        add_plug(group,root,keys,0,12,False,lod)
    else:
        add_plug(group,root,keys,0,2,False,lod)
        add_plug(group,root,keys,2,2,True,lod)
    if lod:
        return
    width = 6.0 if total==12 else 3.26
    box("Demo PCB carrier",(0,-.18,-.118),(width,1.86,.216),fr4,group,root,.055)
    marking = "ATX / MAIN POWER" if total==12 else "CPU / EPS 12V"
    legend(marking,(-width*.44,-.949,.0),.153,group,root)
    routes = [[(x,-.36,-.006),(x,-.62,-.006),(x+.10,-.73,-.006)]
              for x in [(i-(total-1)/2)*PITCH for i in range(total)]]
    tubes("Copper fanout under solder mask",routes,.008,fr4,group,root)


if __name__ == "__main__":
    default = bpy.context.scene
    scenes = [
        shot("atx24",lambda group,lod: build(group,lod,ATX_KEYS),
             (3.5,-8.6,8.2),(0,.35,.85),7.35,-.23),
        shot("eps8",lambda group,lod: build(group,lod,EPS_KEYS),
             (2.7,-6.7,6.5),(0,.38,.71),4.55,-.23),
    ]
    bpy.context.window.scene = scenes[0]
    bpy.data.scenes.remove(default)
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"board-power.blend"))
    for scene in scenes:
        bpy.context.window.scene = scene
        bpy.ops.render.render(write_still=True)
