from build import rows
# material+tone letters (tone 0 deep shadow … 4 highlight); '.' clear; fixed: E eye, G buckle
MAT = {
 'Y':('hair',0),'y':('hair',1),'h':('hair',2),'H':('hair',3),'J':('hair',4),
 'Q':('skin',0),'q':('skin',1),'s':('skin',2),'S':('skin',3),'Z':('skin',4),
 'R':('tunic',0),'r':('tunic',1),'t':('tunic',2),'T':('tunic',3),'W':('tunic',4),
 'N':('legs',0),'n':('legs',1),'p':('legs',2),'P':('legs',3),
 'B':('belt',1),'b':('belt',2),'G':('buckle',2),
 'O':('shoe',0),'o':('shoe',1),'X':('shoe',2),
 'E':('eye',0),
}
VF = {  # villager, front, standing (24×48)
 1:[(9,"HHhhhy")], 2:[(8,"JHHhhhyY")], 3:[(7,"HJHhhhhhyY")], 4:[(7,"HHhhhhhhyY")],
 5:[(7,"HHHSssssyY")], 6:[(7,"HSSssssqqY")], 7:[(7,"SSsEssEsqq")], 8:[(7,"SSsssqssqQ")],
 9:[(8,"SsssssqQ")], 10:[(8,"SssQQsqQ")], 11:[(9,"SsssqQ")], 12:[(10,"qqqQ")], 13:[(10,"sqQQ")],
 14:[(6,"TTTtqsqQttrr")],
 15:[(4,"TW"),(6,"TTttqQttttrR"),(18,"tr")],
}
T16={16:"TWTttTrttrrR",17:"TTTttTrttrrR"}
for y in range(16,25): VF[y]=[(3,"TTr"),(6,T16.get(y,"TTtttTrttrrR")),(18,"trR")]
VF[25]=[(3,"TTr"),(6,"bbbbbGGbbbBB"),(18,"trR")]
VF[26]=[(3,"TTr"),(6,"BBBBBGGBBBBB"),(18,"trR")]
for y in (27,28): VF[y]=[(3,"TTr"),(6,"TTtttTrttrrR"),(18,"trR")]
VF[29]=[(3,"trr"),(6,"TTtttTrttrrR"),(18,"rrR")]
VF[30]=[(3,"SsQ"),(6,"TTtttTrttrrR"),(18,"sqQ")]
VF[31]=[(3,"Ssq"),(6,"trrrrtrrrrRR"),(18,"sqQ")]
VF[32]=[(4,"qq"),(7,"Pppn"),(13,"ppnN"),(18,"qQ")]
for y in range(33,42): VF[y]=[(7,"PPpn" if y in (36,37) else "Pppn"),(13,"Ppnn" if y in (36,37) else "ppnN")]
VF[42]=[(7,"XooO"),(13,"XooO")]; VF[43]=[(7,"XooO"),(13,"XooO")]
VF[44]=[(7,"XXoO"),(13,"XooO")]; VF[45]=[(6,"XXXoO"),(13,"XXooO")]; VF[46]=[(6,"XXooO"),(13,"XoooO")]; VF[47]=[(6,"OOOOO"),(13,"OOOOO")]
FRONT = rows(24, VF, 48)
VS = {  # villager, from the side (facing right), mid-stride (24×48)
 1:[(10,"HHhhy")], 2:[(9,"JHHhhhy")], 3:[(8,"HJHhhhhyY")], 4:[(8,"HHhhhhhhy")], 5:[(8,"HHhhhhy"),(15,"SS")],
 6:[(8,"Hhhhy"),(13,"SSSs")], 7:[(8,"hhh"),(11,"Sq"),(13,"SsEs")], 8:[(8,"hhy"),(11,"Sq"),(13,"Sssss")],
 9:[(8,"yY"),(10,"qSssss")], 10:[(10,"qSsssQ")], 11:[(11,"qSssq")], 12:[(11,"qqqQ")], 13:[(11,"sqQ")],
 14:[(9,"TTTtttr")],
}
for y in range(15,25): VS[y]=[(8,"TTTtttrrR")]
VS[25]=[(8,"bbbbbbbBB")]; VS[26]=[(8,"BBBBBBBBB")]
for y in range(27,30): VS[y]=[(8,"TTTtttrrR")]
VS[30]=[(7,"TTTTtttrrR")]; VS[31]=[(7,"trrrrrrrRR")]
# the near arm, swung forward: lit along its top, a shadow where it crosses the body
ARM={15:(10,"WWTR"),16:(10,"WTtrR"),17:(10,"TTtrR"),18:(11,"TTtrR"),19:(11,"TTtrR"),20:(11,"TTtrR"),21:(12,"TTtr"),22:(12,"TTtr"),23:(12,"TTtr"),24:(13,"TTtr"),
     25:(13,"TTtr"),26:(13,"TTtr"),27:(14,"trr"),28:(14,"SsQ"),29:(14,"Ssq"),30:(15,"qQ")}
for y,(x,t) in ARM.items(): VS[y]=VS.get(y,[])+[(x,t)]
for y in range(32,44):
    k=(y-32)/11; bx=round(9-k*3); fx=round(12+k*3)
    VS[y]=[(bx,"nnN"),(fx,"PPpn" if y<40 else "Ppn")]
VS[44]=[(4,"ooO"),(15,"XooO")]; VS[45]=[(3,"oooO"),(15,"XXooO")]; VS[46]=[(3,"OOOO"),(15,"XXoooO")]; VS[47]=[(15,"OOOOOO")]
SIDE = rows(24, VS, 48)
