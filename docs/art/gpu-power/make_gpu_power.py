"""No-brand GPU auxiliary power connectors and cable-end macro scenes."""
from pathlib import Path
from math import radians
import sys

import bpy

OUT = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0,str(OUT.parent/"board-power"))
from make_board_power import bore, box, cable, empty, fr4, header_polymer, legend
from make_board_power import nickel, pad, plug_polymer, shot, tab_polymer, tubes


def populate_header(group,root,pitch,pattern,compact,lod):
    width = (len(pattern[0])-1)*pitch+.48
    box("Header landing",(0,0,.071),(width,pitch+.52,.142),header_polymer,group,root,.032)
    for row,line in enumerate(pattern):
        for col,shape in enumerate(line):
            x = (col-(len(line)-1)/2)*pitch
            y = (row-.5)*pitch
            bore("Power cavity with shaped key",(x,y,.375),pitch,pitch-.067,.47,
                 shape=="x",header_polymer,group,root)
            box("GPU terminal power post",(x,y,.337),(.061,.061,.39),
                nickel,group,root,.009 if not lod else 0)
    for side in (-1,1):
        box("Shrouded header side",(0,side*(pitch/2+.24),.346),(width,.064,.55),
            header_polymer,group,root,.024)
    catch_y = -.67 if compact else -.49
    box("Shell catch ramp",(0 if compact else -pitch/2,catch_y,.44),(.35,.15,.15),
        tab_polymer,group,root,.025)
    if compact:
        box("Signal shelf",(0,-.49,.29),(.99,.26,.39),header_polymer,group,root,.033)
        for i in range(4):
            x = (i-1.5)*.17
            bore("Sideband well",(x,-.49,.479),.168,.106,.238,False,header_polymer,group,root)
            box("GPU terminal sideband post",(x,-.49,.432),(.035,.035,.134),nickel,group,root)


def build_plug(group,root,pitch,pattern,first,count,compact,aux,lod):
    all_cols = len(pattern[0])
    center = (first+(count-1)/2-(all_cols-1)/2)*pitch
    name = "aux" if aux else "main"
    pos = (center,0,.414) if lod else (center+(.27 if aux else 0),.96+(aux*.19),1.40)
    plug = empty("plug_"+name,group,pos,root)
    if not lod:
        plug.rotation_euler.x = radians(-111 if not aux else -101)
    width = count*pitch-.045
    wire_paths = []
    for row in range(2):
        y = (row-.5)*pitch
        for i in range(count):
            x = (i-(count-1)/2)*pitch
            bore("Keyed plug mating nose",(x,y,.178),pitch-.098,pitch-.195,.356,
                 pattern[row][first+i]=="x",plug_polymer,group,plug,True)
            for sign in (-1,1):
                box("Recessed plug terminal lip",(x+sign*(pitch-.231)/2,y,.170),
                    (.035,.087,.134),nickel,group,plug,.009 if not lod else 0)
            wire_paths.append([(x,y,.82),(x,y,.98),(x*.99+.025,y,1.13),
                               (x*.96+.13,y*.97,1.39),(x*.87+.33,y*.85,1.69),
                               (x*.78+.58,y*.73,1.95)])
    wall_y = pitch*.5+.21
    for sign in (-1,1):
        box("Molded plug long wall",(0,sign*wall_y,.585),(width,.097,.578),
            plug_polymer,group,plug,.033)
        box("Molded plug end wall",(sign*(width/2-.044),0,.585),(.088,2*wall_y,.578),
            plug_polymer,group,plug,.031)
    box("Cable exit backing",(0,0,.858),(width,wall_y*1.88,.102),plug_polymer,group,plug,.025)
    tubes("Harness power leads",wire_paths,.081 if compact else .094,cable,group,plug,lod)
    box("Harness removable comb",(.38,0,1.74),(width*.84,.50,.095),tab_polymer,group,plug,.016)
    if not compact and all_cols==4:
        for y in (-.24,.24):
            tongue = width/2 if not aux else -width/2
            box("6+2 locating rail",(tongue,y,.61),(.110,.137,.364),tab_polymer,group,plug,.025)
    if compact:
        box("Sideband protective shroud",(0,-.49,.603),(.88,.233,.288),
            tab_polymer,group,plug,.029)
        signals = []
        for i in range(4):
            x = (i-1.5)*.17
            bore("Sideband plug cell",(x,-.49,.204),.126,.078,.379,
                 False,plug_polymer,group,plug)
            box("Sideband plug terminal lip",(x,-.49,.188),(.024,.032,.112),
                nickel,group,plug)
            signals.append([(x,-.47,.79),(x,-.465,1.04),(x+.038,-.434,1.20),(x+.21,-.33,1.48)])
        tubes("Harness sideband leads",signals,.041,cable,group,plug,lod)
    if not lod:
        for i in range(count*2-1):
            x = (i-(count-1))*(pitch*.48)
            box("Grip rib",(x,wall_y+.046,.644),(.046,.046,.32),
                tab_polymer,group,plug,.013)
    if aux:
        return
    pivot = empty("latch_main",group,(0,-(.62 if compact else wall_y),.813),plug)
    beam = box("Flex latch beam",(0,-.064,-.267),(.32,.09,.586),
               tab_polymer,group,pivot,.024)
    beam.rotation_euler.x = radians(-7)
    box("Lock hook",(0,-.052,-.543),(.273,.141,.123),tab_polymer,group,pivot,.024)
    box("Thumb lever",(0,-.134,.083),(.426,.126,.22),tab_polymer,group,pivot,.026)


def build(group,lod,compact):
    root = empty("Graphics card edge power mount",group)
    pitch = .30 if compact else .42
    # Matching mechanical silhouettes for the learning model, not an electrical pin map.
    pattern = ("x..x.x",".xx.x.") if compact else ("xx.x",".x..")
    populate_header(group,root,pitch,pattern,compact,lod)
    build_plug(group,root,pitch,pattern,0,6 if compact else 3,compact,False,lod)
    if not compact:
        build_plug(group,root,pitch,pattern,3,1,False,True,lod)
    if lod:
        return
    box("Graphics card PCB edge fragment",(0,-.16,-.11),(3.69,1.94,.2),fr4,group,root,.049)
    for i in range(11):
        x = (i-5)*.27
        box("PCB exposed SMD pad",(x,.59,.003),(.09,.13,.025),pad,group,root,.009)
        box("Board filtering component",(x,.61,.068),(.087,.143,.124),
            header_polymer,group,root,.018)
    title = "GPU / 12V-2x6" if compact else "GPU / PCIe 6+2"
    legend(title,(-1.61,-.979,.007),.165,group,root)


default = bpy.context.scene
scenes = [
    shot("gpu-pcie-6plus2",lambda group,lod: build(group,lod,False),
         (2.30,-7.6,6.9),(0,.69,.63),5.18,-.23),
    shot("gpu-12v-2x6",lambda group,lod: build(group,lod,True),
         (2.09,-7.6,6.8),(0,.70,.62),5.18,-.23),
]
bpy.context.window.scene = scenes[0]
bpy.data.scenes.remove(default)
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"gpu-power.blend"))
for scene in scenes:
    bpy.context.window.scene = scene
    bpy.ops.render.render(write_still=True)
