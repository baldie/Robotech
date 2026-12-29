A="&at=yard&bigger=waves&wave=lull"
for i in 1 2 3; do for w in 17 14 2; do
DIST=/tmp/h/distX bash /tmp/h/br.sh X$w-$i 345 "$A$w"
DIST=/tmp/h/distY bash /tmp/h/br.sh Y$w-$i 345 "$A$w"
done; done; echo ALLDONE
