import re

with open("src/components/DashboardStats.tsx", "r") as f:
    content = f.read()

old_rank_order = """  const rankOrder = [
    "Marsdya", "Marsda", "Marsma", 
    "Kolonel", "Letkol", "Mayor", 
    "Kapten", "Lettu", "Letda",
    "Peltu", "Pembantu Letnan Satu",
    "Pelda", "Pembantu Letnan Dua",
    "Serma", "Sersan Mayor",
    "Serka", "Sersan Kepala",
    "Sertu", "Sersan Satu",
    "Serda", "Sersan Dua",
    "Kopka", "Kopral Kepala",
    "Koptu", "Kopral Satu",
    "Kopda", "Kopral Dua",
    "Praka", "Prajurit Kepala",
    "Pratu", "Prajurit Satu",
    "Prada", "Prajurit Dua"
  ];"""

new_rank_order = """  const rankOrder = [
    "Marsekal", "Marsdya", "Marsda", "Marsma", 
    "Kolonel", "Letkol", "Mayor", 
    "Kapten", "Lettu", "Letda",
    "Peltu", "Pembantu Letnan Satu",
    "Pelda", "Pembantu Letnan Dua", "Peldau",
    "Serma", "Sersan Mayor",
    "Serka", "Sersan Kepala",
    "Sertu", "Sersan Satu",
    "Serda", "Sersan Dua",
    "Kopka", "Kopral Kepala",
    "Koptu", "Kopral Satu",
    "Kopda", "Kopral Dua",
    "Praka", "Prajurit Kepala",
    "Pratu", "Prajurit Satu",
    "Prada", "Prajurit Dua"
  ];"""

content = content.replace(old_rank_order, new_rank_order)

with open("src/components/DashboardStats.tsx", "w") as f:
    f.write(content)

