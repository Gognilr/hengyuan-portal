"""Copy DB-referenced uploaded originals from a verified restore into a NEW non-webroot private directory.
Use only after stopping writes. Original backup (including unreferenced files) remains intact.
This tool never sets publication status or entitlement and does not copy release/static brand assets.
"""
import argparse,json,os,tempfile
from pathlib import Path
from backup_portal import checked_path,distinct,require,segment,inventory,staged,transfer,MAX_TOTAL,MAX_FILES
from upgrade_offline import ro,check

def stage(db,old_private,old_public,out):
    db,a,b,out=map(checked_path,(db,old_private,old_public,out));distinct(db,a,b,out)
    require(db.is_file() and not any(Path(str(db)+s).exists() for s in ('-wal','-shm','-journal')),'require closed restored database')
    require(not any(p.name.lower() in ('public','wwwroot','htdocs') for p in (out,*out.parents)),'destination must be a private upload volume')
    layouts=[inventory(a),inventory(b)]
    with ro(db) as c:
        check(c)
        names=c.execute('SELECT filename FROM media ORDER BY filename').fetchall()
    require(len(names)<=MAX_FILES,'media count limit')
    folded=set();total=0
    with staged(out) as work:
        for (name,) in names:
            require(isinstance(name,str),'unresolved filename');segment(name)
            import unicodedata
            key=unicodedata.normalize('NFC',name).casefold()
            require(key not in folded,'duplicate or ambiguous original filename');folded.add(key)
            sources=[base/name for base,entries in zip((a,b),layouts) if entries.get(name) is not None]
            require(sources,'referenced original missing')
            result=transfer(sources[0],work/name);os.chmod(work/name,0o600)
            total+=result['bytes'];require(total<=MAX_TOTAL,'copy limit exceeded')
            if len(sources)==2:
                with tempfile.TemporaryDirectory(dir=work) as d:
                    require(transfer(sources[1],Path(d)/'second')==result,'ambiguous original content')
    return {'quarantined_originals':len(names),'bytes':total}
if __name__=='__main__':
    p=argparse.ArgumentParser(description=__doc__)
    for n in ('db','private-media','public-media','out'):p.add_argument('--'+n,required=True)
    a=p.parse_args();print(json.dumps(stage(a.db,a.private_media,a.public_media,a.out)))
